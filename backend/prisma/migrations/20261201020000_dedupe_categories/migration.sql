-- Reassign any existing requests from legacy category names to the 8 approved categories,
-- then remove the legacy duplicate categories.

UPDATE "maintenance_requests"
SET "category_id" = (SELECT "id" FROM "maintenance_categories" WHERE "name" = 'Electrical & Lighting' LIMIT 1)
WHERE "category_id" IN (SELECT "id" FROM "maintenance_categories" WHERE "name" = 'Electrical')
  AND EXISTS (SELECT 1 FROM "maintenance_categories" WHERE "name" = 'Electrical & Lighting');

UPDATE "maintenance_requests"
SET "category_id" = (SELECT "id" FROM "maintenance_categories" WHERE "name" = 'Plumbing & Water' LIMIT 1)
WHERE "category_id" IN (SELECT "id" FROM "maintenance_categories" WHERE "name" = 'Plumbing')
  AND EXISTS (SELECT 1 FROM "maintenance_categories" WHERE "name" = 'Plumbing & Water');

UPDATE "maintenance_requests"
SET "category_id" = (SELECT "id" FROM "maintenance_categories" WHERE "name" = 'Heating & Cooling' LIMIT 1)
WHERE "category_id" IN (SELECT "id" FROM "maintenance_categories" WHERE "name" = 'HVAC')
  AND EXISTS (SELECT 1 FROM "maintenance_categories" WHERE "name" = 'Heating & Cooling');

UPDATE "maintenance_requests"
SET "category_id" = (SELECT "id" FROM "maintenance_categories" WHERE "name" = 'Building & Facilities' LIMIT 1)
WHERE "category_id" IN (SELECT "id" FROM "maintenance_categories" WHERE "name" = 'General Maintenance')
  AND EXISTS (SELECT 1 FROM "maintenance_categories" WHERE "name" = 'Building & Facilities');

DELETE FROM "maintenance_categories"
WHERE "name" IN ('Electrical', 'Plumbing', 'HVAC', 'General Maintenance');
