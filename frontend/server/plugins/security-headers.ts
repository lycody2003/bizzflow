export default defineNitroPlugin((nitroApp) => {
  nitroApp.hooks.hook("render:response", (response) => {
    delete (response.headers as Record<string, string | undefined>)[
      "x-powered-by"
    ];
  });
});
