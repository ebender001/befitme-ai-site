// Back4App client settings. This file is served publicly, so it may hold only
// client keys. NEVER put the master key (or the REST master key) here.
// Find both values in the Back4App dashboard: App Settings > Security & Keys.
export const config = {
  serverURL: "https://parseapi.back4app.com",
  applicationId: "kvvEN6nQLg9YHY4jioUTujrUhGQ0YTafezKCCWCK",
  javascriptKey: "f35Zx1nCELdTy46LSfVI1YEwiHZxXSBP1yOdZEUd",
};

export const isConfigured =
  !config.applicationId.startsWith("PASTE_") &&
  !config.javascriptKey.startsWith("PASTE_");
