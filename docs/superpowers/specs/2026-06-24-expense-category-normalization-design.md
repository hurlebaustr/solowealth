# Expense Category Normalization Design

## Goal

Replace SoloWealth expense categories with the approved list only, while leaving income categories unchanged and preserving existing expense, recurring rule, and budget-limit history.

## Approved Expense Categories

- Rent
- Water
- Electricity
- Wi-Fi
- Subscriptions
- Phone
- Truck Gas
- Car Insurance
- Truck Maintenance & Repairs
- Groceries
- Restaurants & Cafés
- Bars & Entertainment
- Hobbies & Projects
- Household Supplies
- Personal Care / Toiletries
- Medical / Copays / Prescriptions
- Clothing
- Gifts
- Travel
- Emergency Fund
- Roth IRA / Investing
- Future Truck / Major Purchases
- Miscellaneous Buffer

## Approach

Use a normalize-and-preserve-history migration. The category utility will expose the approved expense category names as the source of truth. New installs will seed only these expense categories plus the existing income categories. Existing installs will run a new Dexie version upgrade that creates missing approved expense categories, remaps old expense category references to approved categories, and removes expense categories outside the approved set after references are moved.

## Remapping Policy

Known legacy categories will map to the closest approved category:

- Rent/Mortgage -> Rent
- Food -> Groceries
- Utilities -> Electricity
- Gas -> Truck Gas
- Recurring -> Subscriptions
- Other -> Miscellaneous Buffer
- Restaurants/Cafes -> Restaurants & Cafés
- Shopping & Household -> Household Supplies
- Phone & Utilities -> Phone
- Gifts & Transfers -> Gifts
- Travel & Events -> Travel

Any remaining non-approved expense category will be remapped to Miscellaneous Buffer before deletion. If an approved category already exists, the migration reuses it rather than creating a duplicate.

## Affected Data

The migration updates `expenses.categoryId`, expense `recurringRules.categoryId`, and `budgetLimits.categoryId` when their current category is renamed or removed. Income categories are not changed. Existing transaction amounts, dates, merchant names, descriptions, payment methods, and recurring instance keys are not changed.

## App Behavior

Expense forms, ledgers, dashboards, and budget views will read the normalized categories from the database as they do today. Category suggestion rules will be updated to target the approved names. The budget planning table will be renamed to match approved category labels where it currently shows old labels or grouped labels.

## Testing

Tests will verify that the approved expense list is added once, legacy categories are remapped into approved categories, income categories remain unchanged, and merchant/description suggestions return approved category names. Existing budget-plan tests will be updated for the approved labels and totals.
