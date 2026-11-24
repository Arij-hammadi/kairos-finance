/** Enforces Conventional Commits: type(scope): description */
export default {
  extends: ['@commitlint/config-conventional'],
  rules: {
    // Allowed scopes (the scope itself stays optional).
    'scope-enum': [
      2,
      'always',
      ['web', 'api', 'shared', 'mock-bank', 'ai', 'docs', 'ci', 'deps', 'repo'],
    ],
  },
};
