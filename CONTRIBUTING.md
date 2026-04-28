# Contributing to Universe Lib

## Development

``` bash
npm run dev 		# Run vitest in --watch mode for development
npm run typecheck 	# Type-check with tsc --noEmit
npm run lint 		# Run eslint checks
npm test 			# Run all tests with vitest
npm run check 		# typecheck + lint + test
```

## Publish

``` bash
npm version patch   # 0.1.0 → 0.1.1（fix）
npm version minor   # 0.1.0 → 0.2.0（new feature）
npm version major   # 0.1.0 → 1.0.0（breaking change）
npm publish
```
