// `astro check` reads TypeScript's JavaScript API, which TypeScript 7 (the project's `tsc`) no
// longer has. It asks for TypeScript as a peer and would get the project's: it gets a TypeScript 6
// of its own instead.
export const hooks = {
  readPackage(pkg) {
    if (pkg.name === "@astrojs/check") {
      delete pkg.peerDependencies.typescript;
      pkg.dependencies.typescript = "^6.0.0";
    }
    return pkg;
  },
};
