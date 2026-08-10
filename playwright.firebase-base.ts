import { defineConfig, type PlaywrightTestConfig } from '@playwright/test';

const HOST = '127.0.0.1';
const DATABASE_EMULATOR_HOST = `${HOST}:9000`;

export type FirebaseApp = {
  /** Playwright project name, and the emulator namespace the app talks to (`<name>-test`). */
  name: string;
  /** The package.json script that serves the app, run as `npm run <script>`. */
  script: string;
  port: number;
  /** Only needed when a package serves more than one app, to split the tests between them. */
  testMatch?: string;
  testIgnore?: string;
};

const baseURL = (app: FirebaseApp) => `http://${HOST}:${app.port}`;

const webServer = (app: FirebaseApp) => ({
  command: `npm run ${app.script} -- --host ${HOST} --port ${app.port}`,
  port: app.port,
  reuseExistingServer: false,
  env: {
    VITE_FIREBASE_DATABASE_EMULATOR_HOST: DATABASE_EMULATOR_HOST,
    VITE_FIREBASE_DATABASE_URL: `http://${DATABASE_EMULATOR_HOST}?ns=${app.name}-test`
  }
});

/**
 * Config for apps tested against the firebase emulators. Each app gets its own dev server,
 * on its own port, pointed at its own emulator namespace.
 *
 * A single app needs no project of its own: every test shares its baseURL, and a lone
 * webServer (an object rather than a list) is what makes playwright infer that baseURL.
 * Several apps get one project each, split by testMatch/testIgnore.
 */
export default function firebaseBase([first, ...rest]: [FirebaseApp, ...FirebaseApp[]]): PlaywrightTestConfig {
  const apps = [first, ...rest];

  const shared: PlaywrightTestConfig = {
    testDir: 'tests',
    testMatch: '**/*.spec.ts',
    timeout: 120000,
    use: { headless: true, actionTimeout: 10000 }
  };

  if (!rest.length) {
    return defineConfig({
      ...shared,
      use: { ...shared.use, baseURL: baseURL(first) },
      webServer: webServer(first)
    });
  }

  return defineConfig({
    ...shared,
    projects: apps.map((app) => ({
      name: app.name,
      ...(app.testMatch ? { testMatch: app.testMatch } : {}),
      ...(app.testIgnore ? { testIgnore: app.testIgnore } : {}),
      use: { baseURL: baseURL(app) }
    })),
    webServer: apps.map(webServer)
  });
}
