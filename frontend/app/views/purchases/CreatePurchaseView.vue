<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import type {
  Product,
  ProductCurrency,
  ProductVariant,
  StandardProduct,
} from '~/types/product'
import type { Category } from '~/types/category'
import type {
  CreatePurchaseSupplierInput,
  PurchaseCurrency,
  PurchaseDiscountType,
} from '~/types/purchases'
import { getApiErrorMessage } from '@utils/api-error'

const props = defineProps<{
  purchaseId?: string
}>()

type Line = {
  key: string
  productId: string
  variantId: string | null
  name: string
  variantName: string | null
  sku: string
  imageUrl: string | null
  unitCost: number
  currency: ProductCurrency
  qty: number
}

const {
  $productService,
  $productVariantService,
  $categoryService,
  $purchaseService,
} = useNuxtApp()
const { business, loadBusiness } = useBusiness()

const businessId = computed(() => business.value?.id ?? '')
const products = ref<Product[]>([])
const categoriesData = ref<Category[]>([])
const cart = ref<Line[]>([])
const query = ref('')
const selectedCategory = ref('all')
const loading = ref(false)
const error = ref('')
const submitting = ref(false)

const variants = ref<Record<string, ProductVariant[]>>({})
const selected = ref<Record<string, string>>({})
const loadingVariants = ref('')
const brokenImages = ref<Record<string, boolean>>({})

const purchaseCurrency = ref<PurchaseCurrency>('USD')
const discountType = ref<PurchaseDiscountType>('fixed')
const discountValue = ref<number>(0)
const supplierInvoiceNumber = ref('')
const notes = ref('')

const supplier = reactive({
  name: '',
  phone: '',
  email: '',
  address: '',
})

const isEditing = computed(() => Boolean(props.purchaseId))
const pageTitle = computed(() => isEditing.value ? 'Edit Purchase' : 'Create Purchase')

const active = computed(() =>
  products.value.filter(product => product.status === 'active'),
)

const categories = computed(() => [
  { id: 'all', name: 'All Products' },
  ...categoriesData.value
    .filter(category => category.isActive)
    .map(category => ({ id: category.id, name: category.name })),
])

function getCategoryName(product: Product): string {
  const category = categoriesData.value.find(
    item => item.id === product.category,
  )

  return category?.name || product.categoryName || 'Uncategorized'
}

const shown = computed(() => {
  const search = query.value.trim().toLowerCase()

  return active.value.filter(product => {
    const matchesCategory = selectedCategory.value === 'all'
      || product.category === selectedCategory.value

    const matchesSearch = !search || [
      product.name,
      getCategoryName(product),
      product.type === 'standard' ? product.sku : '',
    ].filter(Boolean).join(' ').toLowerCase().includes(search)

    return matchesCategory && matchesSearch
  })
})

const count = computed(() =>
  cart.value.reduce((total, line) => total + line.qty, 0),
)

const subtotal = computed(() =>
  cart.value.reduce(
    (total, line) => total + Number(line.unitCost || 0) * line.qty,
    0,
  ),
)

function roundMoney(value: number, currency: PurchaseCurrency) {
  const factor = currency === 'USD' ? 100 : 1
  return Math.round(value * factor) / factor
}

const discountAmount = computed(() => {
  const value = Number(discountValue.value) || 0

  if (value <= 0) return 0

  const amount = discountType.value === 'percentage'
    ? subtotal.value * value / 100
    : value

  return Math.min(roundMoney(amount, purchaseCurrency.value), subtotal.value)
})

const grandTotal = computed(() =>
  Math.max(
    roundMoney(subtotal.value - discountAmount.value, purchaseCurrency.value),
    0,
  ),
)

const canCreate = computed(() =>
  !!businessId.value && cart.value.length > 0 && !submitting.value,
)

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
  } catch {
    categoriesData.value = []
  }
}

async function loadProducts() {
  if (!businessId.value) return

  loading.value = true
  error.value = ''

  try {
    products.value = await $productService.getProducts(businessId.value)
  } catch (e) {
    error.value = getApiErrorMessage(e, 'Unable to load products.')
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
    error.value = getApiErrorMessage(e, 'Unable to load variants.')
  } finally {
    loadingVariants.value = ''
  }
}

function add(line: Omit<Line, 'qty'>) {
  if (cart.value.length && purchaseCurrency.value !== line.currency) {
    error.value =
      `This product uses ${line.currency}. Complete this purchase in ${purchaseCurrency.value} or remove the current items first.`
    return
  }

  if (!cart.value.length) {
    purchaseCurrency.value = line.currency
  }

  const existing = cart.value.find(item => item.key === line.key)

  if (existing) {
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
    unitCost: product.costPrice,
    currency: product.currency,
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
    unitCost: variant.costPrice,
    currency: variant.currency,
  })
}

function quantity(line: Line, amount: number) {
  if (!Number.isInteger(amount) || amount < 1) return
  line.qty = amount
}

function removeLine(key: string) {
  cart.value = cart.value.filter(line => line.key !== key)
}

function clearCart() {
  cart.value = []
  discountValue.value = 0
  error.value = ''
}

function supplierPayload(): CreatePurchaseSupplierInput | null {
  const value = {
    name: supplier.name.trim() || null,
    phone: supplier.phone.trim() || null,
    email: supplier.email.trim() || null,
    address: supplier.address.trim() || null,
  }

  if (!value.name && !value.phone && !value.email && !value.address) {
    return null
  }

  return value
}

async function submitPurchase() {
  if (!canCreate.value) return

  if (!cart.value.length) {
    error.value = 'Add at least one product before saving the purchase.'
    return
  }

  const discount = Number(discountValue.value)

  if (!Number.isFinite(discount) || discount < 0) {
    error.value = 'Discount must be a non-negative number.'
    return
  }

  if (discountType.value === 'percentage' && discount > 100) {
    error.value = 'Percentage discount cannot exceed 100.'
    return
  }

  if (discountType.value === 'fixed' && discount > subtotal.value) {
    error.value = 'Discount cannot exceed the subtotal.'
    return
  }

  if (cart.value.some(line => !Number.isFinite(line.unitCost) || line.unitCost < 0)) {
    error.value = 'Every item needs a valid non-negative unit cost.'
    return
  }

  submitting.value = true
  error.value = ''

  try {
    const payload = {
      currency: purchaseCurrency.value,
      supplier: supplierPayload(),
      supplierInvoiceNumber: supplierInvoiceNumber.value.trim() || null,
      items: cart.value.map(line => ({
        productId: line.productId,
        variantId: line.variantId,
        quantity: line.qty,
        unitCost: line.unitCost,
      })),
      discount: discount > 0
        ? { type: discountType.value, value: discount }
        : null,
      notes: notes.value.trim() || null,
    }

    const purchase = props.purchaseId
      ? await $purchaseService.updateDraftPurchase(
          props.purchaseId,
          businessId.value,
          payload,
        )
      : await $purchaseService.createDraftPurchase(payload)

    await navigateTo(`/purchases/${purchase.id}`)
  } catch (e) {
    error.value = getApiErrorMessage(e, 'Unable to create the purchase.')
  } finally {
    submitting.value = false
  }
}

async function loadPurchaseForEdit() {
  if (!props.purchaseId || !businessId.value) return

  try {
    const purchase = await $purchaseService.getPurchase(
      props.purchaseId,
      businessId.value,
    )

    if (purchase.status !== 'draft') {
      error.value = 'Only draft purchases can be edited.'
      return
    }

    if (purchase.supplier) {
      supplier.name = purchase.supplier.name || ''
      supplier.phone = purchase.supplier.phone || ''
      supplier.email = purchase.supplier.email || ''
      supplier.address = purchase.supplier.address || ''
    }

    supplierInvoiceNumber.value = purchase.supplierInvoiceNumber || ''
    notes.value = purchase.notes || ''
    purchaseCurrency.value = purchase.currency
    discountType.value = purchase.discount?.type || 'fixed'
    discountValue.value = purchase.discount
      ? Number(purchase.discount.value)
      : 0

    cart.value = purchase.items.map(item => ({
      key: `${item.productId}:${item.variantId || 'standard'}`,
      productId: item.productId,
      variantId: item.variantId ?? null,
      name: item.productName,
      variantName: item.variantName ?? null,
      sku: item.sku || '',
      imageUrl:
        products.value.find(product => product.id === item.productId)
          ?.imageUrl ?? null,
      unitCost: Number(item.unitCost),
      currency: purchase.currency,
      qty: item.quantity,
    }))
  } catch (e) {
    error.value = getApiErrorMessage(
      e,
      'Unable to load this purchase for editing.',
    )
  }
}

onMounted(async () => {
  await loadBusiness()
  await Promise.all([loadProducts(), loadCategories()])

  if (props.purchaseId) {
    await loadPurchaseForEdit()
  }
})
</script>

<template>
  <main class="create-purchase">
    <header class="page-head">
      <div>
        <NuxtLink
          :to="isEditing ? `/purchases/${props.purchaseId}` : '/purchases'"
          class="back-link"
        >
          <span>←</span>
          {{ isEditing ? 'Back to Purchase' : 'Back to Purchases' }}
        </NuxtLink>

        <span class="eyebrow">
          {{ isEditing ? 'Edit purchase order' : 'New purchase order' }}
        </span>
        <h1>{{ pageTitle }}</h1>
        <p>
          {{
            isEditing
              ? 'Update the supplier, items, cost, and totals for this draft.'
              : 'Add products, set their cost, and record supplier details.'
          }}
        </p>
      </div>

      <div class="unit-counter">
        <span class="unit-counter-icon"><Icon name="lucide:package-plus" /></span>
        <div>
          <strong>{{ count }}</strong>
          <small>Units in order</small>
        </div>
      </div>
    </header>

    <div v-if="error" class="error-message" role="alert">
      <Icon name="lucide:circle-exclamation-point" />
      <span>{{ error }}</span>
      <button type="button" aria-label="Dismiss error" @click="error = ''">×</button>
    </div>

    <div class="workspace">
      <section class="panel catalog-panel">
        <div class="section-title">
          <div>
            <h2>Product Catalog</h2>
            <p>Select products to restock.</p>
          </div>

          <span class="result-count">{{ shown.length }} products</span>
        </div>

        <div class="search-wrap">
          <Icon name="lucide:search" class="search-icon" />
          <input
            v-model="query"
            class="search"
            type="search"
            placeholder="Search products, SKU or category..."
          >
          <button
            v-if="query"
            class="clear-search"
            type="button"
            aria-label="Clear search"
            @click="query = ''"
          >
            ×
          </button>
        </div>

        <nav class="category-tabs" aria-label="Filter products by category">
          <button
            v-for="category in categories"
            :key="category.id"
            type="button"
            class="category-tab"
            :class="{ active: selectedCategory === category.id }"
            @click="selectedCategory = category.id"
          >
            {{ category.name }}
          </button>
        </nav>

        <div v-if="loading" class="loading-state">
          <span class="loader"></span>
          <p>Loading your products...</p>
        </div>

        <div v-else-if="!shown.length" class="empty-products">
          <span class="empty-icon"><Icon name="lucide:package-search" /></span>
          <h3>No products found</h3>
          <p>
            {{ query
              ? 'Try another search term.'
              : 'You do not have any active products yet.' }}
          </p>
        </div>

        <div v-else class="product-grid">
          <article v-for="product in shown" :key="product.id" class="product-card">
            <div class="product-image">
              <img
                v-if="product.imageUrl && !brokenImages[product.id]"
                :src="product.imageUrl"
                :alt="product.name"
                loading="lazy"
                @error="brokenImages[product.id] = true"
              >
              <div v-else class="image-placeholder">
                <Icon name="lucide:package" />
              </div>

              <span v-if="product.type === 'variant'" class="variant-badge">
                Variants
              </span>
            </div>

            <div class="product-content">
              <span class="product-category">{{ getCategoryName(product) }}</span>
              <h3 :title="product.name">{{ product.name }}</h3>

              <template v-if="product.type === 'standard'">
                <p class="product-cost">
                  Cost
                  <strong>{{ money(product.costPrice, product.currency) }}</strong>
                  {{ product.currency }}
                </p>
                <p class="stock-line">
                  <span class="stock-dot"></span>
                  {{ product.currentStock }} in stock
                </p>
                <small class="product-sku">SKU: {{ product.sku }}</small>

                <button
                  class="add-button"
                  type="button"
                  @click="addStandard(product)"
                >
                  <Icon name="lucide:plus" />
                  Add to purchase
                </button>
              </template>

              <template v-else>
                <button
                  v-if="!variants[product.id]"
                  class="add-button"
                  type="button"
                  :disabled="loadingVariants === product.id"
                  @click="loadVariants(product)"
                >
                  {{
                    loadingVariants === product.id
                      ? 'Loading variants...'
                      : 'Choose variant'
                  }}
                </button>

                <div v-else class="variant-selector">
                  <div
                    v-if="(variants[product.id] ?? []).length"
                    class="variant-options"
                  >
                    <button
                      v-for="variant in variants[product.id]"
                      :key="variant.id"
                      type="button"
                      class="variant-option"
                      :class="{ selected: selected[product.id] === variant.id }"
                      @click="selected[product.id] = variant.id"
                    >
                      <span class="variant-option-name">
                        {{
                          variant.attributes
                            .map(attribute => `${attribute.name}: ${attribute.value}`)
                            .join(' · ')
                        }}
                      </span>
                      <strong>
                        {{ money(variant.costPrice, variant.currency) }}
                        {{ variant.currency }}
                      </strong>
                      <small>{{ variant.stockQuantity }} in stock</small>
                    </button>
                  </div>

                  <p v-else class="no-variants">
                    No active variants available.
                  </p>

                  <button
                    class="add-button"
                    type="button"
                    :disabled="!selected[product.id] || !variants[product.id]?.length"
                    @click="addVariant(product)"
                  >
                    <Icon name="lucide:plus" />
                    Add to purchase
                  </button>
                </div>
              </template>
            </div>
          </article>
        </div>
      </section>

      <aside class="panel order-panel">
        <div class="section-title">
          <div>
            <h2>Purchase Order</h2>
            <p>{{ cart.length }} product {{ cart.length === 1 ? 'line' : 'lines' }}</p>
          </div>
          <button
            v-if="cart.length"
            type="button"
            class="clear-button"
            @click="clearCart"
          >
            Clear all
          </button>
        </div>

        <section class="supplier-section">
          <div class="subsection-heading">
            <h3>Supplier details</h3>
            <span>Optional</span>
          </div>

          <div class="field-grid">
            <label class="field">
              <span>Supplier name</span>
              <input v-model="supplier.name" type="text" maxlength="150" placeholder="e.g. Acme Supplies">
            </label>
            <label class="field">
              <span>Phone</span>
              <input v-model="supplier.phone" type="tel" maxlength="30" placeholder="012 345 678">
            </label>
            <label class="field field-full">
              <span>Email</span>
              <input v-model="supplier.email" type="email" maxlength="150" placeholder="supplier@example.com">
            </label>
            <label class="field field-full">
              <span>Address</span>
              <input v-model="supplier.address" type="text" maxlength="500" placeholder="Supplier address">
            </label>
            <label class="field field-full">
              <span>Supplier invoice #</span>
              <input v-model="supplierInvoiceNumber" type="text" maxlength="100" placeholder="Supplier bill / reference number">
            </label>
          </div>
        </section>

        <section class="order-items-section">
          <div class="subsection-heading">
            <h3>Items</h3>
            <span>{{ count }} units</span>
          </div>

          <div v-if="!cart.length" class="empty-order">
            <Icon name="lucide:shopping-bag" />
            <p>No items yet</p>
            <small>Add products from the catalog to build this purchase.</small>
          </div>

          <div v-else class="order-lines">
            <article v-for="line in cart" :key="line.key" class="order-line">
              <div class="line-top">
                <div class="line-image">
                  <img
                    v-if="line.imageUrl && !brokenImages[line.key]"
                    :src="line.imageUrl"
                    :alt="line.name"
                    @error="brokenImages[line.key] = true"
                  >
                  <Icon v-else name="lucide:package" />
                </div>
                <div class="line-info">
                  <strong>{{ line.name }}</strong>
                  <small v-if="line.variantName">{{ line.variantName }}</small>
                  <small>{{ line.sku }}</small>
                </div>
                <button
                  type="button"
                  class="remove-line"
                  aria-label="Remove item"
                  @click="removeLine(line.key)"
                >
                  ×
                </button>
              </div>

              <div class="line-controls">
                <div class="quantity-control">
                  <button
                    type="button"
                    aria-label="Decrease quantity"
                    :disabled="line.qty <= 1"
                    @click="quantity(line, line.qty - 1)"
                  >
                    −
                  </button>
                  <input
                    type="number"
                    min="1"
                    :value="line.qty"
                    :aria-label="`Quantity for ${line.name}`"
                    @change="quantity(line, Number(($event.target as HTMLInputElement).value))"
                  >
                  <button
                    type="button"
                    aria-label="Increase quantity"
                    @click="quantity(line, line.qty + 1)"
                  >
                    +
                  </button>
                </div>

                <label class="unit-cost-field">
                  <span>Unit cost</span>
                  <div>
                    <input
                      v-model.number="line.unitCost"
                      type="number"
                      min="0"
                      step="0.01"
                      :aria-label="`Unit cost for ${line.name}`"
                    >
                    <small>{{ line.currency }}</small>
                  </div>
                </label>

                <div class="line-total">
                  <span>Total</span>
                  <strong>{{ money(line.unitCost * line.qty, line.currency) }}</strong>
                </div>
              </div>
            </article>
          </div>
        </section>

        <div class="currency-row">
          <label for="purchase-currency">Purchase currency</label>
          <select
            id="purchase-currency"
            v-model="purchaseCurrency"
            :disabled="cart.length > 0"
          >
            <option value="USD">USD — US Dollar</option>
            <option value="KHR">KHR — Cambodian Riel</option>
          </select>
        </div>

        <div class="discount-row">
          <label for="purchase-discount">Discount</label>
          <div class="discount-control">
            <select v-model="discountType" aria-label="Discount type">
              <option value="fixed">Fixed</option>
              <option value="percentage">%</option>
            </select>
            <input
              id="purchase-discount"
              v-model.number="discountValue"
              type="number"
              min="0"
              :max="discountType === 'percentage' ? 100 : undefined"
              step="0.01"
              aria-label="Discount value"
            >
          </div>
        </div>

        <dl class="totals">
          <div>
            <dt>Subtotal</dt>
            <dd>{{ money(subtotal, purchaseCurrency) }} {{ purchaseCurrency }}</dd>
          </div>
          <div>
            <dt>Discount</dt>
            <dd>− {{ money(discountAmount, purchaseCurrency) }} {{ purchaseCurrency }}</dd>
          </div>
          <div class="grand-total">
            <dt>Total</dt>
            <dd>{{ money(grandTotal, purchaseCurrency) }} {{ purchaseCurrency }}</dd>
          </div>
        </dl>

        <label class="field field-full">
          <span>Notes</span>
          <textarea
            v-model="notes"
            rows="2"
            maxlength="1000"
            placeholder="Optional delivery or purchase notes"
          />
        </label>

        <button
          type="button"
          class="submit-button"
          :disabled="!canCreate"
          @click="submitPurchase"
        >
          <Icon v-if="submitting" name="lucide:loader-circle" class="spin" />
          {{
            submitting
              ? 'Saving purchase...'
              : isEditing
                ? 'Update Purchase'
                : 'Create Purchase'
          }}
        </button>

        <p class="submit-hint">
          {{
            isEditing
              ? 'Changes stay in draft until you receive the stock.'
              : 'This saves a purchase draft. You can review it and receive stock on the next page.'
          }}
        </p>
      </aside>
    </div>
  </main>
</template>

<style scoped lang="scss">
.create-purchase {
  color: #172033;
  background: #f7f8fb;
  min-height: 100%;
  padding: 28px 30px;
}

.page-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 20px;
  margin-bottom: 22px;

  h1 {
    margin: 7px 0 5px;
    font-size: 27px;
    font-weight: 750;
    letter-spacing: -0.6px;
  }

  p {
    margin: 0;
    color: #667085;
    font-size: 13px;
  }
}

.back-link {
  display: inline-block;
  color: #2f5bff;
  font-size: 13px;
  font-weight: 650;
  text-decoration: none;

  &:hover {
    text-decoration: underline;
  }
}

.eyebrow {
  display: block;
  margin-top: 14px;
  color: #2f5bff;
  font-size: 11px;
  font-weight: 750;
  letter-spacing: 0.14em;
  text-transform: uppercase;
}

.unit-counter {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 15px;
  border: 1px solid #e8ecf2;
  border-radius: 11px;
  background: #fff;

  strong,
  small {
    display: block;
  }

  strong {
    font-size: 17px;
  }

  small {
    margin-top: 2px;
    color: #667085;
    font-size: 11px;
  }
}

.unit-counter-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 34px;
  height: 34px;
  border-radius: 9px;
  background: #eef4ff;
  color: #2f5bff;
  font-size: 18px;
}

.error-message {
  display: flex;
  align-items: center;
  gap: 9px;
  margin-bottom: 16px;
  padding: 12px 15px;
  border: 1px solid #fecdca;
  border-radius: 9px;
  background: #fef3f2;
  color: #b42318;
  font-size: 12px;

  span {
    flex: 1;
  }

  button {
    border: 0;
    background: none;
    color: inherit;
    font-size: 19px;
    cursor: pointer;
  }
}

.workspace {
  display: grid;
  grid-template-columns: minmax(0, 1.55fr) minmax(340px, 0.95fr);
  align-items: start;
  gap: 20px;
}

.panel {
  min-width: 0;
  padding: 21px;
  border: 1px solid #e8ecf2;
  border-radius: 15px;
  background: #fff;
  box-shadow: 0 4px 18px rgb(16 24 40 / 3%);
}

.section-title {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 14px;
  margin-bottom: 17px;

  h2 {
    margin: 0;
    font-size: 17px;
    font-weight: 700;
  }

  p {
    margin: 5px 0 0;
    color: #667085;
    font-size: 12px;
  }
}

.result-count {
  padding: 5px 9px;
  border-radius: 7px;
  background: #f1f4fa;
  color: #475467;
  font-size: 11px;
  font-weight: 650;
}

.clear-button {
  border: 0;
  background: transparent;
  color: #b42318;
  font: inherit;
  font-size: 12px;
  font-weight: 650;
  cursor: pointer;
}

.search-wrap {
  position: relative;
  margin-bottom: 16px;

  .search-icon {
    position: absolute;
    top: 50%;
    left: 12px;
    color: #98a2b3;
    font-size: 16px;
    transform: translateY(-50%);
  }

  .search {
    box-sizing: border-box;
    width: 100%;
    height: 40px;
    padding: 0 36px;
    border: 1px solid #e3e6ee;
    border-radius: 9px;
    background: #fbfcfe;
    color: #344054;
    font: inherit;
    font-size: 12px;
    outline: none;

    &:focus {
      border-color: #a4b9f4;
      background: #fff;
      box-shadow: 0 0 0 3px rgb(47 91 255 / 10%);
    }
  }

  .clear-search {
    position: absolute;
    top: 50%;
    right: 10px;
    border: 0;
    background: none;
    color: #98a2b3;
    font-size: 18px;
    cursor: pointer;
    transform: translateY(-50%);
  }
}

.category-tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-bottom: 17px;
}

.category-tab {
  padding: 7px 11px;
  border: 1px solid transparent;
  border-radius: 8px;
  background: #f5f7fb;
  color: #667085;
  font: inherit;
  font-size: 11px;
  font-weight: 600;
  cursor: pointer;

  &:hover {
    color: #2f5bff;
  }

  &.active {
    border-color: #cbd9ff;
    background: #eef4ff;
    color: #2f5bff;
  }
}

.loading-state,
.empty-products,
.empty-order {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 9px;
  padding: 48px 16px;
  color: #667085;
  text-align: center;

  h3 {
    margin: 0;
    color: #172033;
    font-size: 16px;
  }

  p,
  small {
    margin: 0;
    font-size: 12px;
  }
}

.loader {
  width: 26px;
  height: 26px;
  border: 3px solid #e0e5ed;
  border-top-color: #2f5bff;
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
}

.empty-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 42px;
  height: 42px;
  border-radius: 50%;
  background: #f1f4fa;
  color: #2f5bff;
  font-size: 21px;
}

.product-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(190px, 1fr));
  gap: 13px;
}

.product-card {
  display: flex;
  flex-direction: column;
  overflow: hidden;
  border: 1px solid #e8ecf2;
  border-radius: 12px;
  background: #fff;
  transition: border-color 0.16s ease, box-shadow 0.16s ease;

  &:hover {
    border-color: #cbd9ff;
    box-shadow: 0 5px 18px rgb(16 24 40 / 7%);
  }
}

.product-image {
  position: relative;
  height: 115px;
  background: #f1f4fa;

  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
}

.image-placeholder {
  display: flex;
  align-items: center;
  justify-content: center;
  height: 100%;
  color: #98a2b3;
  font-size: 28px;
}

.variant-badge {
  position: absolute;
  top: 8px;
  left: 8px;
  padding: 4px 7px;
  border-radius: 6px;
  background: #172033;
  color: #fff;
  font-size: 9px;
  font-weight: 700;
  letter-spacing: 0.05em;
  text-transform: uppercase;
}

.product-content {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 5px;
  padding: 12px;

  h3 {
    margin: 0;
    overflow: hidden;
    color: #172033;
    font-size: 13px;
    font-weight: 700;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
}

.product-category {
  color: #98a2b3;
  font-size: 10px;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.04em;
}

.product-cost {
  margin: 2px 0 0;
  color: #667085;
  font-size: 11px;

  strong {
    color: #2f5bff;
    font-size: 13px;
  }
}

.stock-line {
  display: flex;
  align-items: center;
  gap: 5px;
  margin: 0;
  color: #667085;
  font-size: 11px;
}

.stock-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #16834b;
}

.product-sku {
  color: #98a2b3;
  font-size: 10px;
}

.add-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  width: 100%;
  min-height: 34px;
  margin-top: auto;
  padding: 7px 9px;
  border: 1px solid #cbd9ff;
  border-radius: 8px;
  background: #eef4ff;
  color: #2f5bff;
  font: inherit;
  font-size: 11px;
  font-weight: 700;
  cursor: pointer;

  &:hover:not(:disabled) {
    background: #e1ebff;
  }

  &:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }
}

.variant-selector {
  display: flex;
  flex-direction: column;
  gap: 7px;
  margin-top: 4px;
}

.variant-options {
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.variant-option {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 8px;
  border: 1px solid #e3e6ee;
  border-radius: 8px;
  background: #fff;
  color: #475467;
  font: inherit;
  text-align: left;
  cursor: pointer;

  &.selected {
    border-color: #6a5cff;
    background: #f8f7ff;
  }

  strong {
    font-size: 11px;
    color: #2f5bff;
  }

  small {
    font-size: 10px;
    color: #98a2b3;
  }
}

.variant-option-name {
  font-size: 10px;
  font-weight: 600;
}

.no-variants {
  margin: 0;
  color: #667085;
  font-size: 11px;
}

.supplier-section,
.order-items-section {
  padding-top: 17px;
  margin-top: 17px;
  border-top: 1px solid #eef0f4;
}

.subsection-heading {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 11px;

  h3 {
    margin: 0;
    color: #172033;
    font-size: 13px;
    font-weight: 700;
  }

  span {
    color: #98a2b3;
    font-size: 10px;
    font-weight: 600;
  }
}

.field-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}

.field {
  display: flex;
  flex-direction: column;
  gap: 5px;

  > span {
    color: #667085;
    font-size: 11px;
    font-weight: 600;
  }

  input,
  textarea {
    box-sizing: border-box;
    width: 100%;
    padding: 8px 10px;
    border: 1px solid #e3e6ee;
    border-radius: 8px;
    background: #fbfcfe;
    color: #344054;
    font: inherit;
    font-size: 12px;
    outline: none;

    &:focus {
      border-color: #a4b9f4;
      background: #fff;
      box-shadow: 0 0 0 3px rgb(47 91 255 / 10%);
    }
  }

  textarea {
    resize: vertical;
  }
}

.field-full {
  grid-column: 1 / -1;
}

.empty-order {
  padding: 24px 12px;
  border: 1px dashed #d9dee9;
  border-radius: 9px;
  background: #fbfcfe;

  > :first-child {
    font-size: 23px;
    color: #98a2b3;
  }
}

.order-lines {
  display: flex;
  flex-direction: column;
  gap: 9px;
}

.order-line {
  padding: 10px;
  border: 1px solid #e8ecf2;
  border-radius: 10px;
  background: #fcfdff;
}

.line-top {
  display: flex;
  align-items: flex-start;
  gap: 8px;
}

.line-image {
  display: flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 35px;
  height: 35px;
  overflow: hidden;
  border-radius: 7px;
  background: #f1f4fa;
  color: #98a2b3;

  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
}

.line-info {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 2px;
  min-width: 0;

  strong {
    overflow: hidden;
    color: #172033;
    font-size: 12px;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  small {
    color: #98a2b3;
    font-size: 10px;
  }
}

.remove-line {
  flex: none;
  width: 22px;
  height: 22px;
  border: 0;
  border-radius: 6px;
  background: #fef3f2;
  color: #b42318;
  font-size: 16px;
  line-height: 1;
  cursor: pointer;
}

.line-controls {
  display: flex;
  align-items: flex-end;
  gap: 10px;
  margin-top: 9px;
}

.quantity-control {
  display: inline-flex;
  align-items: center;
  height: 32px;
  overflow: hidden;
  border: 1px solid #e3e6ee;
  border-radius: 7px;
  background: #fff;

  button {
    width: 25px;
    height: 100%;
    border: 0;
    background: #f8fafc;
    color: #475467;
    font-size: 15px;
    cursor: pointer;

    &:disabled {
      opacity: 0.4;
      cursor: not-allowed;
    }
  }

  input {
    width: 36px;
    height: 100%;
    border: 0;
    border-right: 1px solid #eef0f4;
    border-left: 1px solid #eef0f4;
    color: #344054;
    font: inherit;
    font-size: 11px;
    text-align: center;
    outline: none;
  }
}

.unit-cost-field {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 3px;
  min-width: 80px;

  > span {
    color: #98a2b3;
    font-size: 9px;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }

  > div {
    display: flex;
    align-items: center;
    gap: 4px;
  }

  input {
    box-sizing: border-box;
    width: 100%;
    height: 32px;
    padding: 0 7px;
    border: 1px solid #e3e6ee;
    border-radius: 7px;
    color: #344054;
    font: inherit;
    font-size: 11px;
    outline: none;
  }

  small {
    color: #98a2b3;
    font-size: 9px;
    font-weight: 600;
  }
}

.line-total {
  display: flex;
  flex: none;
  flex-direction: column;
  align-items: flex-end;
  gap: 3px;

  span {
    color: #98a2b3;
    font-size: 9px;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }

  strong {
    color: #172033;
    font-size: 12px;
  }
}

.currency-row,
.discount-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding-top: 14px;
  margin-top: 14px;
  border-top: 1px solid #eef0f4;

  > label {
    color: #667085;
    font-size: 11px;
    font-weight: 600;
  }

  select,
  input {
    box-sizing: border-box;
    height: 34px;
    padding: 0 9px;
    border: 1px solid #e3e6ee;
    border-radius: 8px;
    background: #fbfcfe;
    color: #344054;
    font: inherit;
    font-size: 12px;
    outline: none;
  }

  select {
    min-width: 145px;
  }

  select:disabled {
    opacity: 0.65;
  }
}

.discount-control {
  display: flex;
  align-items: center;
  gap: 6px;

  select {
    min-width: 76px;
  }

  input {
    width: 84px;
  }
}

.totals {
  display: grid;
  gap: 8px;
  margin: 15px 0;
  padding: 13px;
  border-radius: 10px;
  background: #f8fafc;

  div {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 12px;
  }

  dt {
    color: #667085;
    font-size: 11px;
  }

  dd {
    margin: 0;
    color: #344054;
    font-size: 12px;
    font-weight: 650;
  }

  .grand-total {
    padding-top: 9px;
    margin-top: 1px;
    border-top: 1px solid #e5eaf2;

    dt {
      color: #172033;
      font-size: 12px;
      font-weight: 700;
    }

    dd {
      color: #2f5bff;
      font-size: 17px;
      font-weight: 750;
    }
  }
}

.submit-button {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  width: 100%;
  min-height: 43px;
  margin-top: 15px;
  padding: 11px;
  border: 0;
  border-radius: 9px;
  background: #2f5bff;
  color: #fff;
  font: inherit;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;

  &:hover:not(:disabled) {
    background: #1c43d6;
  }

  &:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }
}

.submit-hint {
  margin: 9px 0 0;
  color: #98a2b3;
  font-size: 10px;
  line-height: 1.55;
  text-align: center;
}

.spin {
  animation: spin 0.8s linear infinite;
}

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}

@media (max-width: 1000px) {
  .workspace {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 640px) {
  .create-purchase {
    padding: 20px 14px;
  }

  .page-head {
    flex-direction: column;
  }

  .field-grid {
    grid-template-columns: 1fr;
  }

  .line-controls {
    flex-wrap: wrap;
  }
}
</style>
