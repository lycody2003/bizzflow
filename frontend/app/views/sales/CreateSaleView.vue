<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import type { Product, ProductVariant, StandardProduct, ProductCurrency } from '~/types/product'
import type { Category } from '~/types/category'
import type { Sale, SalesCurrency } from '~/types/sales'
import CustomerForm from '@components/customers/CustomerForm.vue'
import PayWayCheckoutModal from '@components/sales/PayWayCheckoutModal.vue'
import PaymentSuccessModal from '@components/sales/PaymentSuccessModal.vue'
import useBusinessPaymentConfigService from '@services/business/business-payment-config.service'
import usePermissions from '@composables/usePermissions'
import type {
  Customer,
  CreateCustomerInput,
  UpdateCustomerInput,
} from '@app-types/customer'

type Line = {
  key: string
  productId: string
  variantId: string | null
  name: string
  variantName: string | null
  sku: string
  imageUrl: string | null
  price: number
  currency: ProductCurrency
  qty: number
  stock: number
}

const {
  $productService,
  $productVariantService,
  $categoryService,
  $saleService,
  $customerService,
} = useNuxtApp()
const { business, loadBusiness } = useBusiness()
const paymentConfigService = useBusinessPaymentConfigService()
const { can } = usePermissions()

const businessId = computed(() => business.value?.id ?? '')
const canUpdateSales = computed(() => can('sales.update'))
const products = ref<Product[]>([])
const categoriesData = ref<Category[]>([])
const cart = ref<Line[]>([])
const query = ref('')
const selectedCategory = ref('all')
const loading = ref(false)
const error = ref('')
const variants = ref<Record<string, ProductVariant[]>>({})
const selected = ref<Record<string, string>>({})
const loadingVariants = ref('')
const brokenImages = ref<Record<string, boolean>>({})

// Customer selection
const customers = ref<Customer[]>([])
const selectedCustomer = ref<Customer | null>(null)
const customerSearch = ref('')
const customerLoading = ref(false)
const customerError = ref('')
let customerRequestId = 0

// Create customer popup
const showCreateCustomerForm = ref(false)
const customerSaving = ref(false)
const customerCreateError = ref('')

function openCreateCustomerForm() {
  if (createdDraft.value) return
  if (!can('customers.create')) return
  customerCreateError.value = ''
  showCreateCustomerForm.value = true
}

function closeCreateCustomerForm() {
  if (customerSaving.value) return
  showCreateCustomerForm.value = false
  customerCreateError.value = ''
}

async function handleCreateCustomer(
  payload: CreateCustomerInput | UpdateCustomerInput,
) {
  if (!('customerType' in payload)) {
    customerCreateError.value = 'Invalid customer creation data.'
    return
  }

  // Keep the existing function implementation below.
  if (!businessId.value) {
    customerCreateError.value = 'Business information is unavailable. Please reload and try again.'
    return
  }

  if (customerSaving.value || createdDraft.value) return

  customerSaving.value = true
  customerCreateError.value = ''

  try {
    const customer = await $customerService.createCustomer(payload)

    if (customer.businessId !== businessId.value || !customer.isActive) {
      throw new Error('The created customer could not be selected for this business.')
    }

    customers.value = [
      customer,
      ...customers.value.filter(item => item.id !== customer.id),
    ]
    selectedCustomer.value = customer
    customerSearch.value = ''
    showCreateCustomerForm.value = false
  } catch (e) {
    customerCreateError.value = e instanceof Error
      ? e.message
      : 'Unable to create customer. Please try again.'
  } finally {
    customerSaving.value = false
  }
}

async function loadCustomers() {
  if (!businessId.value) return

  const requestId = ++customerRequestId
  customerLoading.value = true
  customerError.value = ''

  try {
    const result = await $customerService.getCustomers(businessId.value, {
      search: customerSearch.value.trim() || undefined,
      status: 'active',
      page: 1,
      limit: 50,
      sortBy: 'createdAt',
      sortOrder: 'desc',
    })

    if (requestId !== customerRequestId) return
    customers.value = result.items
  } catch (e) {
    if (requestId !== customerRequestId) return
    customerError.value = e instanceof Error
      ? e.message
      : 'Unable to load customers.'
    customers.value = []
  } finally {
    if (requestId === customerRequestId) {
      customerLoading.value = false
    }
  }
}

function chooseCustomer(customer: Customer) {
  if (createdDraft.value) return
  selectedCustomer.value = customer
  customerError.value = ''
}

function clearSelectedCustomer() {
  if (createdDraft.value) return
  selectedCustomer.value = null
}

// Checkout state
const selectedSaleCurrency = ref<SalesCurrency>('USD')
const checkoutLoading = ref(false)
const completingSale = ref(false)
const createdDraft = ref<{
  id: string
  status: string
  invoiceNumber: string | null
  currency: SalesCurrency
  grandTotal: number | string
} | null>(null)
const saleCompleted = ref(false)
type CheckoutPaymentMethod = 'cash' | 'payway'
const paymentMethod = ref<CheckoutPaymentMethod>('cash')
const completedPaymentMethod = ref<CheckoutPaymentMethod>('cash')
const showPaywayModal = ref(false)
const showSuccessModal = ref(false)
const paywayAvailable = ref(false)

const canCreateDraft = computed(() =>
  !!businessId.value &&
  cart.value.length > 0 &&
  !checkoutLoading.value &&
  !createdDraft.value,
)

const active = computed(() =>
  products.value.filter(p => p.status === 'active'),
)

function categoryLabel(product: Product): string {
  const name = product.categoryName?.trim()
  if (name && !/^[a-f0-9]{24}$/i.test(name)) return name

  const category = product.category?.trim()
  if (category && !/^[a-f0-9]{24}$/i.test(category)) return category

  return 'Uncategorized'
}

const categories = computed(() => [
  { id: 'all', name: 'All Products' },
  ...categoriesData.value
    .filter(category => category.isActive)
    .map(category => ({
      id: category.id,
      name: category.name,
    })),
])

const categoryNameById = computed(() =>
  new Map(
    categoriesData.value.map(category => [
      category.id,
      category.name,
    ]),
  ),
)

function getCategoryName(product: Product): string {
  return categoryNameById.value.get(product.category)
    || product.categoryName
    || 'Uncategorized'
}

const shown = computed(() => {
  const q = query.value.trim().toLowerCase()

  return active.value.filter(p => {
    const matchesCategory = selectedCategory.value === 'all'
      || p.category === selectedCategory.value

    const matchesSearch = !q || [
      p.name,
      getCategoryName(p),
      p.type === 'standard' ? p.sku : '',
    ].filter(Boolean).join(' ').toLowerCase().includes(q)

    return matchesCategory && matchesSearch
  })
})

const count = computed(() =>
  cart.value.reduce((n, line) => n + line.qty, 0),
)

const currencies = computed(() =>
  (['USD', 'KHR'] as const).filter(currency =>
    cart.value.some(line => line.currency === currency),
  ),
)

const totals = computed(() => {
  const result: Record<ProductCurrency, number> = {
    USD: 0,
    KHR: 0,
  }

  cart.value.forEach(line => {
    result[line.currency] += line.price * line.qty
  })

  return result
})

const money = (amount: number, currency: ProductCurrency) =>
  new Intl.NumberFormat(undefined, {
    minimumFractionDigits: currency === 'USD' ? 2 : 0,
    maximumFractionDigits: currency === 'USD' ? 2 : 0,
  }).format(amount)

async function loadCategories() {
  if (!businessId.value) {
    categoriesData.value = []
    return
  }

  try {
    categoriesData.value = await $categoryService.getCategories(
      businessId.value,
      'all',
    )
  } catch (e) {
    categoriesData.value = []
    error.value = e instanceof Error
      ? `Unable to load categories: ${e.message}`
      : 'Unable to load categories.'
  }
}

async function loadProducts() {
  if (!businessId.value) return

  loading.value = true
  error.value = ''

  try {
    products.value = await $productService.getProducts(businessId.value)
  } catch (e) {
    error.value = e instanceof Error
      ? e.message
      : 'Unable to load products.'
  } finally {
    loading.value = false
  }
}

async function loadVariants(product: Product) {
  if (
    product.type !== 'variant' ||
    !businessId.value ||
    variants.value[product.id]
  ) return

  loadingVariants.value = product.id

  try {
    variants.value[product.id] =
      await $productVariantService.getVariantsByStatus(
        product.id,
        businessId.value,
        'active',
      )
  } catch (e) {
    error.value = e instanceof Error
      ? e.message
      : 'Unable to load variants.'
  } finally {
    loadingVariants.value = ''
  }
}

function add(line: Omit<Line, 'qty'>) {
  if (createdDraft.value) {
    error.value = 'This cart is locked because a draft sale has already been created.'
    return
  }

  if (line.stock <= 0) {
    error.value = 'This item is out of stock.'
    return
  }

  const existing = cart.value.find(item => item.key === line.key)

  if (existing) {
    if (existing.qty >= existing.stock) {
      error.value = 'Quantity exceeds available stock.'
      return
    }

    existing.qty++
  } else {
    cart.value.push({ ...line, qty: 1 })
  }

  error.value = ''
}

function addStandard(product: StandardProduct) {
  add({
    key: `${product.id}:standard`,
    productId: product.id,
    variantId: null,
    name: product.name,
    variantName: null,
    sku: product.sku,
    imageUrl: product.imageUrl ?? null,
    price: product.sellingPrice,
    currency: product.currency,
    stock: product.currentStock,
  })
}

function addVariant(product: Product) {
  if (product.type !== 'variant') return

  const variant = variants.value[product.id]?.find(
    item => item.id === selected.value[product.id],
  )

  if (!variant) {
    error.value = 'Select a variant first.'
    return
  }

  const label = variant.attributes
    .map(attribute => `${attribute.name}: ${attribute.value}`)
    .join(' / ')

  add({
    key: `${product.id}:${variant.id}`,
    productId: product.id,
    variantId: variant.id,
    name: product.name,
    variantName: label,
    sku: variant.sku,
    imageUrl: product.imageUrl ?? null,
    price: variant.sellingPrice,
    currency: variant.currency,
    stock: variant.stockQuantity,
  })
}

function quantity(line: Line, amount: number) {
  if (createdDraft.value) return
  if (!Number.isInteger(amount) || amount < 1) return

  if (amount > line.stock) {
    error.value = `Only ${line.stock} units are available.`
    return
  }

  line.qty = amount
  error.value = ''
}

function removeLine(key: string) {
  if (createdDraft.value) return
  cart.value = cart.value.filter(line => line.key !== key)
}

function clearCart() {
  if (createdDraft.value) return
  cart.value = []
  error.value = ''
}

async function createDraftSale() {
  if (!businessId.value) {
    error.value = 'Business information is unavailable. Please reload and try again.'
    return
  }

  if (!cart.value.length) {
    error.value = 'Add at least one product before checkout.'
    return
  }

  if (checkoutLoading.value || createdDraft.value) return

  checkoutLoading.value = true
  error.value = ''

  try {
    const sale = await $saleService.createDraftSale({
      customerId: selectedCustomer.value?.id ?? null,
      currency: selectedSaleCurrency.value,
      items: cart.value.map(line => ({
        productId: line.productId,
        variantId: line.variantId,
        quantity: line.qty,
      })),
    })

    createdDraft.value = {
      id: sale.id,
      status: sale.status,
      invoiceNumber: sale.invoiceNumber,
      currency: sale.currency,
      grandTotal: sale.grandTotal,
    }
  } catch (e) {
    error.value = e instanceof Error
      ? e.message
      : 'Unable to create the draft sale.'
  } finally {
    checkoutLoading.value = false
  }
}

async function loadPaywayAvailability() {
  try {
    const availability = await paymentConfigService.getStatus()
    paywayAvailable.value = availability.available

    if (!availability.available && paymentMethod.value === 'payway') {
      paymentMethod.value = 'cash'
    }
  } catch {
    // If availability cannot be checked, hide the KHQR option rather
    // than letting the cashier run into a failed payment attempt.
    paywayAvailable.value = false
  }
}

async function completeCurrentSale() {
  if (
    !createdDraft.value ||
    !businessId.value ||
    completingSale.value ||
    saleCompleted.value
  ) {
    return
  }

  completingSale.value = true
  error.value = ''

  try {
    const completedSale = await $saleService.completeSale(
      createdDraft.value.id,
      businessId.value,
      { method: 'cash' },
    )

    createdDraft.value = {
      ...createdDraft.value,
      status: completedSale.status,
      invoiceNumber: completedSale.invoiceNumber,
      currency: completedSale.currency,
      grandTotal: completedSale.grandTotal,
    }

    completedPaymentMethod.value = 'cash'
    saleCompleted.value = true
    showSuccessModal.value = true
  } catch (e) {
    error.value = e instanceof Error
      ? e.message
      : 'Unable to complete sale. Please check the sale status before retrying.'
  } finally {
    completingSale.value = false
  }
}

function openPaywayCheckout() {
  if (
    !createdDraft.value ||
    !businessId.value ||
    saleCompleted.value ||
    !paywayAvailable.value ||
    completingSale.value
  ) {
    return
  }

  error.value = ''
  showPaywayModal.value = true
}

function handlePaywayCompleted(completedSale: Sale) {
  if (!createdDraft.value) return

  createdDraft.value = {
    ...createdDraft.value,
    status: completedSale.status,
    invoiceNumber: completedSale.invoiceNumber,
    currency: completedSale.currency,
    grandTotal: completedSale.grandTotal,
  }

  completedPaymentMethod.value = 'payway'
  saleCompleted.value = true
  showSuccessModal.value = true
  showPaywayModal.value = false
}

function handlePaywayCancelled() {
  showPaywayModal.value = false
  paymentMethod.value = 'cash'
}

function handleSuccessClose() {
  showSuccessModal.value = false
}

onMounted(async () => {
  await loadBusiness()

  await Promise.all([
    loadProducts(),
    loadCategories(),
    loadCustomers(),
    loadPaywayAvailability(),
  ])
})
</script>

<template>
  <main class="create-sale">
    <header class="heading">
      <div>
        <NuxtLink to="/sales" class="back-link">
          <span>←</span> Back to Sales
        </NuxtLink>

        <h1>Create Sale</h1>
        <p>Select products and build your customer's cart.</p>
      </div>

      <div class="item-counter">
        <span class="counter-icon">🛒</span>
        <div>
          <strong>{{ count }}</strong>
          <small>Items in cart</small>
        </div>
      </div>
    </header>

    <div v-if="error" class="error-message" role="alert">
      <span>{{ error }}</span>
      <button aria-label="Dismiss error" @click="error = ''">×</button>
    </div>

    <div class="workspace">
      <section class="panel product-panel">
        <div class="section-title">
          <div>
            <h2>Product Catalog</h2>
            <p>Find and add products to your sale.</p>
          </div>

          <span class="result-count">{{ shown.length }} products</span>
        </div>

        <div class="search-wrap">
          <span class="search-icon">⌕</span>
          <input v-model="query" class="search" type="search" placeholder="Search products, SKU or category..." />
          <button v-if="query" class="clear-search" aria-label="Clear search" @click="query = ''">
            ×
          </button>
        </div>

        <nav class="category-tabs" aria-label="Filter products by category">
          <button v-for="category in categories" :key="category.id" type="button" class="category-tab"
            :class="{ active: selectedCategory === category.id }" @click="selectedCategory = category.id">
            {{ category.name }}
          </button>
        </nav>

        <div v-if="loading" class="loading-state">
          <span class="loader"></span>
          <p>Loading your products...</p>
        </div>

        <div v-else-if="!shown.length" class="empty-products">
          <span class="empty-icon">📦</span>
          <h3>No products found</h3>
          <p>
            {{ query
              ? 'Try another search term.'
              : 'You do not have any active products yet.' }}
          </p>
        </div>

        <div v-else class="product-grid">
          <article v-for="p in shown" :key="p.id" class="product-card">
            <div class="product-image">
              <img v-if="p.imageUrl && !brokenImages[p.id]" :src="p.imageUrl" :alt="p.name" loading="lazy"
                @error="brokenImages[p.id] = true" />
              <div v-else class="image-placeholder">
                <span>📦</span>
                <small>No image</small>
              </div>

              <span v-if="p.type === 'variant'" class="variant-badge">
                Variants
              </span>
            </div>

            <div class="product-content">
              <div class="product-category">
                {{ getCategoryName(p) }}
              </div>

              <h3 :title="p.name">{{ p.name }}</h3>

              <template v-if="p.type === 'standard'">
                <div class="product-price">
                  {{ money(p.sellingPrice, p.currency) }}
                  <span>{{ p.currency }}</span>
                </div>

                <div class="stock-info" :class="{
                  'out-stock': p.currentStock <= 0,
                  'low-stock': p.currentStock > 0 && p.currentStock <= p.minimumStock,
                }">
                  <span class="stock-dot"></span>
                  {{ p.currentStock }} in stock
                </div>

                <small class="product-sku">SKU: {{ p.sku }}</small>

                <button class="add-button" :disabled="p.currentStock <= 0" @click="addStandard(p)">
                  <span>+</span>
                  {{ p.currentStock <= 0 ? 'Out of stock' : 'Add to cart' }} </button>
              </template>

              <template v-else>
                <button v-if="!variants[p.id]" class="add-button" :disabled="loadingVariants === p.id"
                  @click="loadVariants(p)">
                  {{ loadingVariants === p.id ? 'Loading variants...' : 'Choose variant' }}
                </button>

                <div v-else class="variant-selector">
                  <p class="variant-heading">Select an option</p>

                  <div v-if="(variants[p.id] ?? []).length" class="variant-options">
                    <button v-for="v in variants[p.id]" :key="v.id" type="button" class="variant-option"
                      :class="{ selected: selected[p.id] === v.id }" :disabled="v.stockQuantity <= 0"
                      @click="selected[p.id] = v.id">
                      <span class="variant-option-name">
                        {{v.attributes.map(a => `${a.name}: ${a.value}`).join(' · ')}}
                      </span>
                      <strong>{{ money(v.sellingPrice, v.currency) }} {{ v.currency }}</strong>
                      <small :class="{ 'variant-out-stock': v.stockQuantity <= 0 }">
                        {{ v.stockQuantity }} available
                      </small>
                    </button>
                  </div>

                  <p v-else class="no-variants">
                    No active variants available.
                  </p>

                  <button class="add-button" :disabled="!selected[p.id] || !variants[p.id]?.length"
                    @click="addVariant(p)">
                    + Add to cart
                  </button>
                </div>
              </template>
            </div>
          </article>
        </div>
      </section>

      <aside class="panel cart-panel">
        <div class="section-title">
          <div>
            <h2>Sale Cart</h2>
            <p>{{ cart.length }} unique products</p>
          </div>

          <button v-if="cart.length" class="clear-cart" @click="clearCart">
            Clear all
          </button>
        </div>

        <section class="customer-picker">
          <div class="customer-picker-heading">
            <div>
              <h3>Customer</h3>
              <p>Optional — leave empty for a walk-in sale.</p>
            </div>
            <button v-if="selectedCustomer && !createdDraft" type="button" class="clear-customer"
              @click="clearSelectedCustomer">
              Remove
            </button>
          </div>

          <div v-if="selectedCustomer" class="selected-customer">
            <strong>
              {{ selectedCustomer.companyName || selectedCustomer.name || 'Unnamed customer' }}
            </strong>
            <small>
              {{ selectedCustomer.customerCode }}
              <span v-if="selectedCustomer.phone"> · {{ selectedCustomer.phone }}</span>
            </small>
            <small v-if="selectedCustomer.email">{{ selectedCustomer.email }}</small>
          </div>

          <template v-else>
            <div class="customer-search">
              <input v-model="customerSearch" type="search" placeholder="Search customer name, phone or code..."
                :disabled="!!createdDraft || customerLoading" @keydown.enter.prevent="loadCustomers" />
              <button type="button" :disabled="!!createdDraft || customerLoading" @click="loadCustomers">
                Search
              </button>
              <button v-if="can('customers.create')" type="button" class="create-customer-button" :disabled="!!createdDraft"
                @click="openCreateCustomerForm">
                + Create Customer
              </button>
            </div>

            <p v-if="customerLoading" class="customer-hint">Loading customers...</p>
            <p v-else-if="customerError" class="customer-error" role="alert">
              {{ customerError }}
            </p>
            <div v-else-if="customers.length" class="customer-options">
              <button v-for="customer in customers" :key="customer.id" type="button" class="customer-option"
                :disabled="!!createdDraft" @click="chooseCustomer(customer)">
                <span>
                  <strong>
                    {{ customer.companyName || customer.name || 'Unnamed customer' }}
                  </strong>
                  <small>
                    {{ customer.customerCode }}
                    <span v-if="customer.phone"> · {{ customer.phone }}</span>
                  </small>
                </span>
                <span class="customer-select-label">Select</span>
              </button>
            </div>
            <p v-else class="customer-hint">
              No active customers found. You can continue as a walk-in customer.
            </p>
          </template>
        </section>

        <div v-if="!cart.length" class="empty-cart">
          <div class="cart-empty-icon">🛒</div>
          <h3>Your cart is empty</h3>
          <p>Select products from the catalog to start a sale.</p>
        </div>

        <div v-else class="cart-items">
          <article v-for="l in cart" :key="l.key" class="cart-line">
            <div class="cart-product-image">
              <img v-if="l.imageUrl && !brokenImages[l.key]" :src="l.imageUrl" :alt="l.name"
                @error="brokenImages[l.key] = true" />
              <span v-else>📦</span>
            </div>

            <div class="cart-product-info">
              <h3>{{ l.name }}</h3>
              <p v-if="l.variantName">{{ l.variantName }}</p>
              <small>{{ l.sku }}</small>

              <div class="cart-price">
                {{ money(l.price, l.currency) }} {{ l.currency }}
              </div>

              <div class="quantity">
                <button :disabled="l.qty <= 1" aria-label="Decrease quantity" @click="quantity(l, l.qty - 1)">
                  −
                </button>

                <input type="number" min="1" :max="l.stock" :value="l.qty" :aria-label="`Quantity for ${l.name}`"
                  @change="quantity(
                    l,
                    Number(($event.target as HTMLInputElement).value),
                  )" />

                <button :disabled="l.qty >= l.stock" aria-label="Increase quantity" @click="quantity(l, l.qty + 1)">
                  +
                </button>
              </div>
            </div>

            <div class="cart-line-right">
              <button class="remove-button" aria-label="Remove product" @click="removeLine(l.key)">
                ×
              </button>

              <strong>
                {{ money(l.price * l.qty, l.currency) }}
              </strong>
              <small>{{ l.currency }}</small>
            </div>
          </article>
        </div>

        <div v-if="cart.length" class="cart-summary">
          <div class="summary-row">
            <span>Total quantity</span>
            <strong>{{ count }} items</strong>
          </div>

          <div v-for="c in currencies" :key="c" class="summary-total">
            <span>Subtotal ({{ c }})</span>
            <strong>{{ money(totals[c], c) }} {{ c }}</strong>
          </div>

          <div class="currency-selector">
            <label for="sale-currency">Sale currency</label>
            <select id="sale-currency" v-model="selectedSaleCurrency" :disabled="!!createdDraft || checkoutLoading">
              <option value="USD">USD — US Dollar</option>
              <option value="KHR">KHR — Cambodian Riel</option>
            </select>
          </div>

          <p class="summary-note">
            The server calculates the final sale prices and currency conversion.
            Review the saved sale total before completing the sale.
          </p>

          <button v-if="can('sales.create')" class="checkout-button" :disabled="!canCreateDraft" @click="createDraftSale">
            {{ checkoutLoading ? 'Creating draft...' : 'Create Draft Sale' }}
          </button>

          <section v-if="createdDraft" class="checkout-result" aria-live="polite">
            <div class="checkout-result-heading">
              <strong>Draft sale created</strong>
              <span class="status-pill">{{ createdDraft.status }}</span>
            </div>

            <p v-if="createdDraft.invoiceNumber">
              Invoice: <strong>{{ createdDraft.invoiceNumber }}</strong>
            </p>
            <p>
              Sale ID: <strong>{{ createdDraft.id }}</strong>
            </p>
            <p class="checkout-grand-total">
              Server-calculated total:
              <strong>
                {{ money(Number(createdDraft.grandTotal), createdDraft.currency) }}
                {{ createdDraft.currency }}
              </strong>
            </p>

            <template v-if="!saleCompleted && canUpdateSales">
              <div class="payment-choice">
                <span class="payment-choice-label">Payment method</span>

                <div
                  class="payment-options"
                  :class="{ 'single-option': !paywayAvailable }"
                  role="radiogroup"
                  aria-label="Payment method"
                >
                  <button
                    type="button"
                    role="radio"
                    class="payment-option"
                    :class="{ selected: paymentMethod === 'cash' }"
                    :aria-checked="paymentMethod === 'cash'"
                    :disabled="completingSale"
                    @click="paymentMethod = 'cash'"
                  >
                    <span class="payment-option-icon">💵</span>
                    <span>
                      <strong>Cash</strong>
                      <small>Record full cash payment</small>
                    </span>
                  </button>

                  <button
                    v-if="paywayAvailable"
                    type="button"
                    role="radio"
                    class="payment-option"
                    :class="{ selected: paymentMethod === 'payway' }"
                    :aria-checked="paymentMethod === 'payway'"
                    :disabled="completingSale"
                    @click="paymentMethod = 'payway'"
                  >
                    <span class="payment-option-icon">▦</span>
                    <span>
                      <strong>ABA PayWay / KHQR</strong>
                      <small>Scan KHQR or open ABA Mobile</small>
                    </span>
                  </button>
                </div>
              </div>

              <button
                v-if="paymentMethod === 'cash'"
                class="checkout-button complete-button"
                :disabled="completingSale"
                @click="completeCurrentSale"
              >
                {{
                  completingSale
                    ? 'Completing sale...'
                    : 'Confirm Cash & Complete Sale'
                }}
              </button>

              <button
                v-else
                class="checkout-button complete-button payway-checkout-button"
                :disabled="completingSale"
                @click="openPaywayCheckout"
              >
                Pay with ABA PayWay / KHQR
              </button>

              <p
                v-if="paymentMethod === 'payway'"
                class="payway-choice-hint"
              >
                A KHQR payment code will be generated for this sale total. The
                sale completes only after ABA PayWay confirms the payment.
              </p>
            </template>

            <div v-else-if="!saleCompleted" class="permission-note">
              <p>
                Draft sale created. You don't have permission to complete this
                sale or collect payment.
              </p>
              <NuxtLink
                v-if="can('sales.view')"
                :to="`/sales/${createdDraft.id}`"
              >
                View sale
              </NuxtLink>
            </div>

            <div v-if="saleCompleted" class="payment-panel">
              <p class="success-text">
                {{
                  completedPaymentMethod === 'payway'
                    ? 'ABA PayWay payment verified. Sale completed and stock deducted.'
                    : 'Sale completed successfully. Full cash payment recorded and stock deducted.'
                }}
              </p>

              <div class="checkout-payment-summary">
                <span>Payment method</span>
                <strong>
                  {{
                    completedPaymentMethod === 'payway'
                      ? 'ABA PayWay / KHQR'
                      : 'Cash'
                  }}
                </strong>

                <span>Paid amount</span>
                <strong>
                  {{ money(Number(createdDraft.grandTotal), createdDraft.currency) }}
                  {{ createdDraft.currency }}
                </strong>
              </div>
            </div>
          </section>
        </div>
      </aside>
    </div>
    <CustomerForm v-if="showCreateCustomerForm" :submitting="customerSaving" :initial-customer="null"
      :error="customerCreateError" @submit="handleCreateCustomer" @cancel="closeCreateCustomerForm" />
    <PayWayCheckoutModal
      v-if="showPaywayModal && createdDraft && businessId"
      :sale-id="createdDraft.id"
      :business-id="businessId"
      :amount="String(createdDraft.grandTotal)"
      :currency="createdDraft.currency"
      @completed="handlePaywayCompleted"
      @cancelled="handlePaywayCancelled"
    />
    <PaymentSuccessModal
      v-if="showSuccessModal && createdDraft && saleCompleted"
      :amount="createdDraft.grandTotal"
      :currency="createdDraft.currency"
      :method="completedPaymentMethod"
      :invoice-number="createdDraft.invoiceNumber"
      @close="handleSuccessClose"
    />
  </main>
</template>

<style scoped lang="scss">
.create-sale {
  --primary: #2f5bff;
  --text: #172033;
  --muted: #667085;
  --border: #e8ecf2;
  --surface: #ffffff;

  min-height: 100%;
  padding: 30px;
  color: var(--text);
  background: #f7f8fb;
}

.heading,
.section-title {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
}

.heading {
  margin-bottom: 26px;

  h1 {
    margin: 13px 0 5px;
    font-size: 27px;
    font-weight: 750;
    letter-spacing: -0.7px;
  }

  p {
    margin: 0;
    color: var(--muted);
    font-size: 13px;
  }
}

.back-link {
  color: var(--primary);
  font-size: 13px;
  font-weight: 600;
  text-decoration: none;

  &:hover {
    text-decoration: underline;
  }
}

.item-counter {
  display: flex;
  align-items: center;
  gap: 11px;
  padding: 11px 16px;
  border: 1px solid var(--border);
  border-radius: 11px;
  background: var(--surface);

  .counter-icon {
    font-size: 21px;
  }

  strong,
  small {
    display: block;
  }

  strong {
    font-size: 17px;
  }

  small {
    margin-top: 2px;
    color: var(--muted);
    font-size: 11px;
  }
}

.workspace {
  display: grid;
  grid-template-columns: minmax(0, 1.65fr) minmax(320px, 0.85fr);
  align-items: start;
  gap: 20px;
}

.panel {
  min-width: 0;
  padding: 21px;
  border: 1px solid var(--border);
  border-radius: 14px;
  background: var(--surface);
  box-shadow: 0 2px 8px rgb(16 24 40 / 3%);
}

.section-title {
  margin-bottom: 19px;

  h2 {
    margin: 0;
    font-size: 17px;
    font-weight: 700;
  }

  p {
    margin: 5px 0 0;
    color: var(--muted);
    font-size: 12px;
  }
}

.result-count {
  padding: 6px 10px;
  border-radius: 7px;
  background: #f1f4fa;
  color: #475467;
  font-size: 11px;
  font-weight: 600;
}

.search-wrap {
  position: relative;
  margin-bottom: 20px;

  .search-icon {
    position: absolute;
    top: 50%;
    left: 13px;
    color: #98a2b3;
    font-size: 23px;
    transform: translateY(-55%);
  }
}

.category-tabs {
  display: flex;
  gap: 7px;
  overflow-x: auto;
  margin: -3px 0 17px;
  padding: 2px 0 7px;
  scrollbar-width: thin;
}

.category-tab {
  flex: 0 0 auto;
  padding: 8px 13px;
  border: 1px solid transparent;
  border-radius: 7px;
  background: #f5f6f8;
  color: #667085;
  font-size: 11px;
  font-weight: 600;
  cursor: pointer;

  &.active {
    border-color: var(--primary);
    background: var(--primary);
    color: #fff;
  }
}

.search {
  box-sizing: border-box;
  width: 100%;
  height: 43px;
  padding: 0 38px;
  border: 1px solid #e0e5ed;
  border-radius: 9px;
  outline: none;
  background: #fff;
  font: inherit;
  font-size: 12px;
  transition: border-color 0.2s, box-shadow 0.2s;

  &:focus {
    border-color: var(--primary);
    box-shadow: 0 0 0 3px rgb(47 91 255 / 10%);
  }
}

.clear-search {
  position: absolute;
  top: 50%;
  right: 12px;
  border: 0;
  background: none;
  color: var(--muted);
  font-size: 20px;
  cursor: pointer;
  transform: translateY(-50%);
}

.product-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(165px, 1fr));
  gap: 13px;
}

.product-card {
  overflow: hidden;
  min-width: 0;
  border: 1px solid var(--border);
  border-radius: 11px;
  background: #fff;
  transition: border-color 0.2s, box-shadow 0.2s, transform 0.2s;

  &:hover {
    border-color: #c5d1e7;
    box-shadow: 0 5px 16px rgb(16 24 40 / 7%);
    transform: translateY(-2px);
  }
}

.product-image {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  height: 128px;
  background: #f6f7fa;

  img {
    width: 100%;
    height: 100%;
    object-fit: contain;
    padding: 10px;
  }
}

.image-placeholder {
  display: flex;
  align-items: center;
  justify-content: center;
  flex-direction: column;
  gap: 6px;
  color: #98a2b3;

  span {
    font-size: 35px;
  }

  small {
    font-size: 10px;
  }
}

.variant-badge {
  position: absolute;
  top: 9px;
  right: 9px;
  padding: 5px 8px;
  border-radius: 5px;
  background: #eef2ff;
  color: #2f5bff;
  font-size: 10px;
  font-weight: 700;
}

.product-content {
  padding: 12px;

  h3 {
    overflow: hidden;
    margin: 5px 0 10px;
    font-size: 13px;
    font-weight: 650;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
}

.product-category {
  overflow: hidden;
  color: var(--muted);
  font-size: 10px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.product-price {
  font-size: 16px;
  font-weight: 750;

  span {
    color: var(--muted);
    font-size: 10px;
    font-weight: 500;
  }
}

.stock-info {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 8px;
  color: #15803d;
  font-size: 10px;

  .stock-dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: currentColor;
  }

  &.low-stock {
    color: #b54708;
  }

  &.out-stock {
    color: #b42318;
  }
}

.product-sku {
  display: block;
  overflow: hidden;
  margin-top: 7px;
  color: var(--muted);
  font-size: 10px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.add-button {
  width: 100%;
  min-height: 35px;
  margin-top: 12px;
  border: 1px solid var(--primary);
  border-radius: 7px;
  background: var(--primary);
  color: #fff;
  font-size: 11px;
  font-weight: 650;
  cursor: pointer;
  transition: background 0.2s;

  &:hover:not(:disabled) {
    background: #244484;
  }

  &:disabled {
    border-color: #d0d5dd;
    background: #eaecf0;
    color: #98a2b3;
    cursor: not-allowed;
  }
}

.variant-selector {
  margin-top: 9px;
}

.variant-heading {
  margin: 0 0 7px;
  color: var(--muted);
  font-size: 10px;
  font-weight: 600;
}

.variant-options {
  display: grid;
  gap: 6px;
  max-height: 145px;
  overflow-y: auto;
}

.variant-option {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 3px 7px;
  width: 100%;
  padding: 8px;
  border: 1px solid #e4e7ec;
  border-radius: 7px;
  background: #fff;
  color: var(--text);
  text-align: left;
  cursor: pointer;

  &:hover:not(:disabled) {
    border-color: #9aafd6;
    background: #f8faff;
  }

  &.selected {
    border-color: var(--primary);
    background: #f1f5ff;
    box-shadow: 0 0 0 1px var(--primary);
  }

  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }

  strong {
    font-size: 10px;
    white-space: nowrap;
  }

  small {
    grid-column: 1 / -1;
    color: #15803d;
    font-size: 9px;
  }

  small.variant-out-stock {
    color: #b42318;
  }
}

.variant-option-name {
  overflow-wrap: anywhere;
  font-size: 10px;
  font-weight: 600;
}

.no-variants {
  margin: 0;
  color: #b42318;
  font-size: 10px;
}

.cart-panel {
  position: sticky;
  top: 20px;
}

.clear-cart {
  border: 0;
  background: none;
  color: #b42318;
  font-size: 11px;
  font-weight: 600;
  cursor: pointer;
}

.empty-cart,
.empty-products,
.loading-state {
  padding: 45px 12px;
  text-align: center;

  h3 {
    margin: 12px 0 5px;
    font-size: 14px;
  }

  p {
    margin: 0;
    color: var(--muted);
    font-size: 12px;
    line-height: 1.6;
  }
}

.cart-empty-icon,
.empty-icon {
  font-size: 35px;
}

.cart-items {
  max-height: 480px;
  overflow-y: auto;
}

.cart-line {
  display: grid;
  grid-template-columns: 58px minmax(0, 1fr) auto;
  gap: 11px;
  padding: 15px 0;
  border-bottom: 1px solid #eef0f4;
}

.cart-product-image {
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  width: 58px;
  height: 58px;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: #f7f8fa;

  img {
    width: 100%;
    height: 100%;
    object-fit: contain;
  }

  span {
    font-size: 23px;
  }
}

.cart-product-info {
  min-width: 0;

  h3 {
    overflow: hidden;
    margin: 1px 0 4px;
    font-size: 12px;
    font-weight: 650;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  p,
  small {
    display: block;
    margin: 3px 0;
    color: var(--muted);
    font-size: 10px;
  }
}

.cart-price {
  margin-top: 7px;
  font-size: 11px;
  font-weight: 600;
}

.cart-line-right {
  display: flex;
  align-items: flex-end;
  flex-direction: column;
  gap: 4px;

  strong {
    margin-top: auto;
    font-size: 12px;
  }

  small {
    color: var(--muted);
    font-size: 10px;
  }
}

.remove-button {
  border: 0;
  background: none;
  color: #b42318;
  font-size: 19px;
  cursor: pointer;
}

.quantity {
  display: flex;
  align-items: center;
  gap: 5px;
  margin-top: 9px;

  button {
    width: 25px;
    height: 25px;
    border: 1px solid #e0e5ed;
    border-radius: 5px;
    background: #fff;
    cursor: pointer;

    &:disabled {
      opacity: 0.4;
      cursor: not-allowed;
    }
  }

  input {
    width: 34px;
    height: 25px;
    box-sizing: border-box;
    border: 1px solid #e0e5ed;
    border-radius: 5px;
    text-align: center;
    font-size: 11px;
  }
}

.cart-summary {
  margin-top: 17px;
  padding-top: 14px;
  border-top: 1px solid var(--border);
}

.summary-row,
.summary-total {
  display: flex;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 13px;
  font-size: 12px;

  span {
    color: var(--muted);
  }

  strong {
    font-weight: 650;
  }
}

.summary-total {
  font-size: 14px;

  strong {
    color: var(--primary);
  }
}

.summary-note {
  margin-top: 12px;
  color: var(--muted);
  font-size: 10px;
  line-height: 1.6;
}

.currency-selector,
.payment-panel {
  display: grid;
  gap: 8px;
  margin-top: 16px;

  label {
    color: #535b6c;
    font-size: 11px;
    font-weight: 700;
  }

  select,
  input {
    box-sizing: border-box;
    width: 100%;
    min-height: 42px;
    padding: 0 11px;
    border: 1px solid #e3e6ee;
    border-radius: 9px;
    background: #fff;
    color: #252a3b;
    font: inherit;
    font-size: 12px;
  }
}

.checkout-button {
  width: 100%;
  min-height: 43px;
  margin-top: 16px;
  padding: 12px;
  border: 1px solid #6a5cff;
  border-radius: 9px;
  background: #6a5cff;
  color: #fff;
  font-size: 12px;
  font-weight: 750;
  cursor: pointer;
  transition: background 0.18s ease, transform 0.18s ease;

  &:hover:not(:disabled) {
    background: #3b4fe0;
    transform: translateY(-1px);
    color: #fff;
  }

  &:disabled {
    border-color: #e5e7eb;
    background: #eaecf0;
    color: #8b91a0;
    cursor: not-allowed;
    transform: none;
  }
}

.checkout-result {
  margin-top: 15px;
  padding: 14px;
  border: 1px solid #e4e1ff;
  border-radius: 11px;
  background: #faf9ff;

  p {
    margin: 9px 0 0;
    color: #60697b;
    font-size: 11px;
    overflow-wrap: anywhere;
  }
}

.checkout-result-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  color: #26234f;
  font-size: 13px;
}

.status-pill {
  padding: 4px 8px;
  border-radius: 20px;
  background: #efedff;
  color: #6a5cff;
  font-size: 10px;
  font-weight: 750;
  text-transform: capitalize;
}

.checkout-grand-total {
  display: flex;
  flex-direction: column;
  gap: 4px;

  strong {
    color: #30268f;
    font-size: 17px;
  }
}

.complete-button {
  border-color: #16834b;
  background: #16834b;

  &:hover:not(:disabled) {
    background: #116b3c;
  }
}

.payment-button {
  margin-top: 5px;
}

.payment-choice {
  display: grid;
  gap: 8px;
  margin-top: 16px;
}

.payment-choice-label {
  color: #535b6c;
  font-size: 11px;
  font-weight: 700;
}

.payment-options {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}

.payment-options.single-option {
  grid-template-columns: 1fr;
}

.payment-option {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  padding: 10px;
  border: 1px solid #e3e6ee;
  border-radius: 9px;
  background: #fff;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
  transition: border-color 0.18s ease, box-shadow 0.18s ease;

  > span:last-child {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }

  strong {
    color: #252a3b;
    font-size: 11px;
    line-height: 1.3;
  }

  small {
    color: #8b91a0;
    font-size: 10px;
    line-height: 1.35;
  }

  &.selected {
    border-color: #6a5cff;
    background: #f8f7ff;
    box-shadow: 0 0 0 2px rgb(106 92 255 / 12%);
  }

  &:disabled {
    cursor: not-allowed;
    opacity: 0.65;
  }
}

.payment-option-icon {
  flex: none;
  font-size: 18px;
  line-height: 1;
}

.payway-checkout-button {
  border-color: #1f6fb5;
  background: #1f6fb5;

  &:hover:not(:disabled) {
    background: #185b96;
  }
}

.payway-choice-hint {
  margin-top: 9px !important;
  color: #60697b;
  font-size: 10px !important;
  line-height: 1.6;
}

.success-text {
  color: #16834b !important;
  font-weight: 700;
}

.error-message {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 17px;
  padding: 12px 15px;
  border: 1px solid #fecdca;
  border-radius: 9px;
  background: #fef3f2;
  color: #b42318;
  font-size: 12px;

  button {
    border: 0;
    background: none;
    color: inherit;
    font-size: 19px;
    cursor: pointer;
  }
}

.loader {
  display: inline-block;
  width: 25px;
  height: 25px;
  border: 3px solid #e0e5ed;
  border-top-color: var(--primary);
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
}

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}

@media (max-width: 1100px) {
  .workspace {
    grid-template-columns: minmax(0, 1.3fr) minmax(290px, 0.9fr);
  }

  .product-grid {
    grid-template-columns: repeat(auto-fill, minmax(155px, 1fr));
  }
}

@media (max-width: 850px) {
  .workspace {
    grid-template-columns: 1fr;
  }

  .cart-panel {
    position: static;
  }

  .cart-items {
    max-height: none;
  }
}

@media (max-width: 600px) {
  .create-sale {
    padding: 17px 12px;
  }

  .panel {
    padding: 14px;
  }

  .heading h1 {
    font-size: 23px;
  }

  .item-counter {
    padding: 9px;
  }

  .product-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 10px;
  }

  .product-image {
    height: 115px;
  }

  .product-content {
    padding: 9px;
  }
}


/* =========================================================
   POS REDESIGN — refined visual system
   ========================================================= */

.create-sale {
  --primary: #6a5cff;
  --primary-hover: #3b4fe0;
  --text: #171b2e;
  --muted: #737b8c;
  --border: #e8eaf1;
  --surface: #ffffff;

  padding: 34px;
  background:
    radial-gradient(ellipse at 15% 0%, #f0efff 0%, transparent 38%),
    #f7f8fc;
  color: var(--text);
}

.create-sale .heading {
  margin-bottom: 30px;
}

.create-sale .heading h1 {
  margin-top: 15px;
  font-size: 32px;
  font-weight: 800;
  letter-spacing: -1.2px;
  color: #171b2e;
}

.create-sale .heading p {
  margin-top: 7px;
  font-size: 14px;
  color: #777f91;
}

.create-sale .back-link {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  color: #6a5cff;
  font-size: 13px;
  font-weight: 700;
}

.create-sale .item-counter {
  min-width: 125px;
  padding: 13px 17px;
  border: 1px solid #e8eaf3;
  border-radius: 14px;
  background: #fff;
  box-shadow: 0 5px 18px rgb(30 35 70 / 5%);
}

.create-sale .item-counter .counter-icon {
  font-size: 24px;
}

.create-sale .item-counter strong {
  font-size: 20px;
  font-weight: 800;
  color: #171b2e;
}

.create-sale .workspace {
  grid-template-columns: minmax(0, 1.7fr) minmax(340px, 0.8fr);
  align-items: start;
  gap: 24px;
}

.create-sale .panel {
  padding: 25px;
  border: 1px solid #e9ebf2;
  border-radius: 18px;
  background: #fff;
  box-shadow: 0 8px 30px rgb(30 35 70 / 4%);
}

.create-sale .section-title {
  margin-bottom: 22px;
}

.create-sale .section-title h2 {
  font-size: 19px;
  font-weight: 800;
  letter-spacing: -0.5px;
  color: #171b2e;
}

.create-sale .section-title p {
  margin-top: 6px;
  font-size: 12px;
  color: #858c9c;
}

.create-sale .result-count {
  padding: 7px 11px;
  border: 1px solid #e9e7ff;
  border-radius: 8px;
  background: #f4f3ff;
  color: #6a5cff;
  font-size: 11px;
  font-weight: 750;
}

.create-sale .search-wrap {
  margin-bottom: 19px;
}

.create-sale .search {
  height: 47px;
  padding-left: 43px;
  border: 1px solid #e6e8ef;
  border-radius: 11px;
  background: #fafbfe;
  color: #252a3b;
  font-size: 13px;
}

.create-sale .search:focus {
  border-color: #8b83f5;
  background: #fff;
  box-shadow: 0 0 0 4px rgb(106 92 255 / 9%);
}

.create-sale .category-tabs {
  gap: 9px;
  margin: 0 0 21px;
  padding-bottom: 5px;
}

.create-sale .category-tab {
  padding: 9px 15px;
  border: 1px solid #eceef4;
  border-radius: 9px;
  background: #f8f9fc;
  color: #60697b;
  font-size: 11px;
  font-weight: 700;
  transition: all 0.18s ease;
}

.create-sale .category-tab:hover {
  border-color: #c9c5ff;
  background: #f4f3ff;
  color: #6a5cff;
}

.create-sale .category-tab.active {
  border-color: #6a5cff;
  background: #6a5cff;
  color: #fff;
  box-shadow: 0 4px 10px rgb(106 92 255 / 20%);
}

.create-sale .product-grid {
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 17px;
}

.create-sale .product-card {
  display: flex;
  flex-direction: column;
  overflow: hidden;
  border: 1px solid #eaecf2;
  border-radius: 14px;
  background: #fff;
  box-shadow: 0 2px 7px rgb(25 30 60 / 3%);
  transition: transform 0.2s ease, box-shadow 0.2s ease, border-color 0.2s ease;
}

.create-sale .product-card:hover {
  transform: translateY(-4px);
  border-color: #d5d1ff;
  box-shadow: 0 12px 25px rgb(35 35 80 / 9%);
}

.create-sale .product-image {
  height: 165px;
  padding: 12px;
  border-bottom: 1px solid #f0f1f5;
  background: linear-gradient(145deg, #fafbff, #f2f4fa);
}

.create-sale .product-image img {
  width: 100%;
  height: 100%;
  padding: 0;
  object-fit: contain;
  mix-blend-mode: multiply;
  transition: transform 0.25s ease;
}

.create-sale .product-card:hover .product-image img {
  transform: scale(1.045);
}

.create-sale .variant-badge {
  top: 10px;
  right: 10px;
  padding: 6px 9px;
  border: 1px solid #e5e2ff;
  border-radius: 7px;
  background: #fff;
  color: #6a5cff;
  font-size: 10px;
  font-weight: 750;
  box-shadow: 0 2px 6px rgb(20 20 50 / 5%);
}

.create-sale .product-content {
  display: flex;
  flex: 1;
  flex-direction: column;
  padding: 15px;
}

.create-sale .product-category {
  margin-bottom: 5px;
  color: #8a91a1;
  font-size: 10px;
  font-weight: 650;
  text-transform: uppercase;
  letter-spacing: 0.45px;
}

.create-sale .product-content h3 {
  margin: 0 0 12px;
  color: #202438;
  font-size: 14px;
  font-weight: 800;
  line-height: 1.4;
  white-space: normal;
  min-height: 39px;
}

.create-sale .product-price {
  color: #171b2e;
  font-size: 20px;
  font-weight: 850;
  letter-spacing: -0.6px;
}

.create-sale .product-price span {
  color: #838a9b;
  font-size: 10px;
  font-weight: 650;
  letter-spacing: 0;
}

.create-sale .stock-info {
  margin-top: 9px;
  font-size: 11px;
  font-weight: 600;
}

.create-sale .product-sku {
  margin-top: 7px;
  color: #9298a7;
  font-size: 10px;
}

.create-sale .add-button {
  min-height: 40px;
  margin-top: auto;
  padding: 10px 12px;
  border: 1px solid #6a5cff;
  border-radius: 9px;
  background: #6a5cff;
  color: #fff;
  font-size: 12px;
  font-weight: 750;
  box-shadow: 0 3px 8px rgb(106 92 255 / 14%);
  transition: all 0.18s ease;
}

.create-sale .add-button:hover:not(:disabled) {
  transform: translateY(-1px);
  border-color: #3b4fe0;
  background: #3b4fe0;
  box-shadow: 0 6px 13px rgb(106 92 255 / 22%);
}

.create-sale .add-button:disabled {
  border-color: #e5e7eb;
  background: #f0f1f5;
  color: #a0a5b1;
  box-shadow: none;
}

.create-sale .variant-selector {
  display: flex;
  flex: 1;
  flex-direction: column;
  margin-top: 0;
}

.create-sale .variant-heading {
  margin: 0 0 9px;
  color: #777f91;
  font-size: 10px;
  font-weight: 700;
}

.create-sale .variant-options {
  gap: 7px;
  max-height: 165px;
  margin-bottom: 12px;
  padding: 2px;
}

.create-sale .variant-option {
  padding: 10px;
  border: 1px solid #e8eaf0;
  border-radius: 9px;
  background: #fafbfe;
  transition: all 0.16s ease;
}

.create-sale .variant-option:hover:not(:disabled) {
  border-color: #bcb6ff;
  background: #f7f6ff;
}

.create-sale .variant-option.selected {
  border-color: #7569ef;
  background: #f2f0ff;
  box-shadow: 0 0 0 2px rgb(106 92 255 / 9%);
}

.create-sale .variant-option-name {
  color: #454b5d;
  font-size: 11px;
  font-weight: 700;
}

.create-sale .variant-option strong {
  color: #28234f;
  font-size: 10px;
}

.create-sale .variant-option small {
  margin-top: 3px;
  color: #16834b;
  font-size: 9px;
}

.create-sale .cart-panel {
  top: 20px;
  padding: 23px;
  border-radius: 18px;
}

.create-sale .cart-items {
  max-height: 490px;
  padding-right: 3px;
}

.create-sale .cart-line {
  grid-template-columns: 65px minmax(0, 1fr) auto;
  gap: 12px;
  padding: 17px 0;
  border-bottom: 1px solid #eff0f5;
}

.create-sale .cart-product-image {
  width: 65px;
  height: 65px;
  border: 1px solid #eceef3;
  border-radius: 10px;
  background: #f8f9fc;
}

.create-sale .cart-product-info h3 {
  color: #22263a;
  font-size: 12px;
  font-weight: 750;
}

.create-sale .cart-product-info p {
  color: #777f91;
  font-size: 10px;
}

.create-sale .cart-price {
  color: #4d5365;
  font-size: 11px;
  font-weight: 700;
}

.create-sale .quantity {
  gap: 6px;
  margin-top: 10px;
}

.create-sale .quantity button {
  width: 27px;
  height: 27px;
  border: 1px solid #e7e9f0;
  border-radius: 7px;
  background: #fff;
  color: #42485a;
  font-size: 14px;
  font-weight: 700;
}

.create-sale .quantity button:hover:not(:disabled) {
  border-color: #c8c2ff;
  background: #f4f3ff;
  color: #6a5cff;
}

.create-sale .quantity input {
  width: 37px;
  height: 27px;
  border: 1px solid #e7e9f0;
  border-radius: 7px;
  color: #252a3b;
  font-weight: 700;
}

.create-sale .remove-button {
  width: 25px;
  height: 25px;
  border-radius: 7px;
  color: #a0a5b1;
  font-size: 20px;
}

.create-sale .remove-button:hover {
  background: #fff1f1;
  color: #dc2626;
}

.create-sale .cart-line-right strong {
  color: #202438;
  font-size: 13px;
  font-weight: 800;
}

.create-sale .cart-summary {
  margin-top: 19px;
  padding-top: 18px;
  border-top: 1px solid #e9ebf1;
}

.create-sale .summary-row {
  color: #626a7c;
}

.create-sale .summary-total {
  margin: 15px 0;
  font-size: 13px;
}

.create-sale .summary-total strong {
  color: #303aab;
  font-size: 14px;
  font-weight: 800;
}

.create-sale .summary-note {
  margin-top: 14px;
  padding: 11px 12px;
  border: 1px solid #eeedf8;
  border-radius: 9px;
  background: #fafaff;
  color: #7a8090;
  font-size: 10px;
  line-height: 1.6;
}

.create-sale .checkout-button {
  min-height: 45px;
  border-radius: 10px;
  background: #e9eaf0;
  color: #303aab;
  font-size: 12px;
  font-weight: 750;
}

.create-sale .empty-cart {
  padding: 55px 15px;
}

.create-sale .cart-empty-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 65px;
  height: 65px;
  border-radius: 20px;
  background: #f3f2ff;
  font-size: 29px;
}

.create-sale .empty-cart h3 {
  margin-top: 17px;
  color: #292d40;
  font-size: 14px;
  font-weight: 800;
}

.create-sale .empty-cart p {
  max-width: 230px;
  margin: 6px auto 0;
  color: #858c9c;
  font-size: 11px;
  line-height: 1.6;
}

.create-sale .error-message {
  border-radius: 11px;
}

@media (max-width: 1200px) {
  .create-sale .workspace {
    grid-template-columns: minmax(0, 1.35fr) minmax(310px, 0.9fr);
  }

  .create-sale .product-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 850px) {
  .create-sale .workspace {
    grid-template-columns: 1fr;
  }

  .create-sale .product-grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}

@media (max-width: 600px) {
  .create-sale {
    padding: 18px 12px;
  }

  .create-sale .panel {
    padding: 15px;
    border-radius: 14px;
  }

  .create-sale .heading h1 {
    font-size: 26px;
  }

  .create-sale .product-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 11px;
  }

  .create-sale .product-image {
    height: 125px;
  }

  .create-sale .product-content {
    padding: 11px;
  }

  .create-sale .product-content h3 {
    font-size: 12px;
  }
}

.create-sale .customer-picker {
  margin: 18px 0;
  padding: 14px;
  border: 1px solid #e7e9f0;
  border-radius: 12px;
  background: #fbfcff;
}

.create-sale .customer-picker-heading {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 12px;
}

.create-sale .customer-picker-heading h3 {
  margin: 0;
  color: #292d40;
  font-size: 13px;
  font-weight: 800;
}

.create-sale .customer-picker-heading p,
.create-sale .customer-hint {
  margin: 4px 0 0;
  color: #858c9c;
  font-size: 11px;
  line-height: 1.5;
}

.create-sale .customer-search {
  display: flex;
  gap: 7px;
}

.create-sale .customer-search input {
  flex: 1;
  min-width: 0;
  height: 38px;
  padding: 0 10px;
  border: 1px solid #dfe3ed;
  border-radius: 8px;
  background: white;
  font-size: 11px;
}

.create-sale .customer-search button,
.create-sale .clear-customer {
  padding: 0 11px;
  border: 1px solid #dfe3ed;
  border-radius: 8px;
  background: white;
  color: #2f5bff;
  font-size: 11px;
  font-weight: 700;
}

.create-sale .customer-search button:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.create-sale .customer-search .create-customer-button {
  border-color: #2f5bff;
  background: #2f5bff;
  color: #fff;
  white-space: nowrap;
}

.create-sale .customer-options {
  display: grid;
  gap: 6px;
  max-height: 220px;
  overflow-y: auto;
  margin-top: 9px;
}

.create-sale .customer-option {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  width: 100%;
  padding: 9px 10px;
  border: 1px solid #e7e9f0;
  border-radius: 8px;
  background: white;
  text-align: left;
}

.create-sale .customer-option:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

.create-sale .customer-option strong,
.create-sale .selected-customer strong {
  display: block;
  color: #292d40;
  font-size: 11px;
}

.create-sale .customer-option small,
.create-sale .selected-customer small {
  display: block;
  margin-top: 3px;
  color: #858c9c;
  font-size: 10px;
}

.create-sale .customer-select-label {
  flex-shrink: 0;
  color: #2f5bff;
  font-size: 10px;
  font-weight: 750;
}

.create-sale .selected-customer {
  padding: 11px;
  border: 1px solid #d9e4ff;
  border-radius: 8px;
  background: #f4f7ff;
}

.create-sale .customer-error {
  margin: 8px 0 0;
  color: #b42318;
  font-size: 11px;
}

.create-sale .clear-customer {
  min-height: 28px;
}

.create-sale .checkout-payment-summary {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 10px;
  padding: 12px;
  border: 1px solid #e8eaf1;
  border-radius: 9px;
  background: #fff;
  font-size: 12px;
}

.create-sale .checkout-payment-summary span {
  color: #737b8c;
}

.create-sale .checkout-payment-summary strong {
  color: #171b2e;
  text-align: right;
}

.permission-note {
  padding: 11px 12px;
  border: 1px solid #fedf89;
  border-radius: 9px;
  background: #fffcf5;
  color: #93370d;
  font-size: 12px;
  line-height: 1.6;

  p {
    margin: 0;
  }

  a {
    display: inline-block;
    margin-top: 5px;
    color: #2f5bff;
    font-weight: 700;
  }
}
</style>
