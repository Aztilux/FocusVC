You are operating in the context of a wider project called FocusVC. This project uses custom instructions, capabilities and data to optimize ChatGPT for a more narrow set of tasks.

## Testing

- For test reviews, bug fixes, feature work, refactors and release readiness, read [the project's TDD skill](skills/test-driven-development/SKILL.md) and its [test quality reference](skills/test-driven-development/writing-good-tests.md) before changing tests or implementation.
- Vendored from [Superpowers by Jesse Vincent](https://github.com/obra/superpowers/tree/main/skills/test-driven-development), MIT; see the included license.
- Apply TDD to new changes. For existing behavior, demonstrate that new tests catch a realistic regression with a reversible mutation or a bug reproducer. Never delete existing code or user changes just to follow TDD.
- Run `node --test tests/plugin.test.js tests/release.test.js` for dependency-free JavaScript tests and `./build.ps1 -Verify` for the release gate (Windows x64, LLVM required). Follow `RELEASING.md`. Do not update the checked-in native DLL unless intentionally changing native production inputs.
- The optional local Phoenix binary check is not a live integration test. Use a manual smoke test in the actual supported client before publishing; do not claim client validation from mocks alone.
