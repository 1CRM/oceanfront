import globals from "globals";

export default [
  {
    files: [".dependency-cruiser.js"],
    languageOptions: {
      sourceType: "commonjs",
      globals: {
        ...globals.node,
      },
    },
  },
];
