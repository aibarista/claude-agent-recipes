export default {
  extends: ["@commitlint/config-conventional"],
  rules: {
    "scope-enum": [2, "always", ["recipes", "shared", "ci", "docs", "deps", "repo"]],
  },
};
