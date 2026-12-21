/** @type {import('ts-jest').JestConfigWithTsJest} */
module.exports = {
  projects: [
    {
      displayName: "server",
      preset: "ts-jest",
      testEnvironment: "node",
      roots: ["<rootDir>/tests"],
      testMatch: ["**/*.test.ts"],
      testPathIgnorePatterns: ["/node_modules/", "<rootDir>/tests/ui/"],
      moduleFileExtensions: ["ts", "js", "json"],
    },
    {
      // Pure dashboard logic (no DOM rendering); typed with browser globals.
      displayName: "ui",
      testEnvironment: "node",
      roots: ["<rootDir>/tests/ui"],
      testMatch: ["**/*.test.ts"],
      transform: {
        "^.+\\.ts$": [
          "ts-jest",
          {
            tsconfig: {
              target: "ES2022",
              lib: ["ES2022", "DOM"],
              module: "commonjs",
              strict: true,
              esModuleInterop: true,
              skipLibCheck: true,
              types: ["jest", "node"],
            },
          },
        ],
      },
    },
  ],
  collectCoverageFrom: ["src/**/*.ts", "!src/dashboard/dashboard.html"],
  coverageDirectory: "coverage",
};
