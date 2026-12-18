<<<<<<< HEAD
# SKU Generator Grid

A browser-based tool for parsing, validating, and editing SKU lists using the
provided jewelry option definitions.

## Run locally

The app loads `Jewelry_Option_Definitions.csv` with `fetch`, so serve the
project over HTTP instead of opening `index.html` directly. For example, with
Python installed:

```powershell
python -m http.server 8000
```

Then open <http://localhost:8000>.

## Tests

The SKU engine tests use Node.js's built-in test runner and need no package
installation:

```powershell
node --test tests/sku-engine.test.js
```
=======
# sku-generator
>>>>>>> 1dbc9dc984793c4ec7e568ec8c315e7024c9c19e
