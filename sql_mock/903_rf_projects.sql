-- RF projects: 3 projects grouping the RF composites and filters; everything else stays in General.
-- Only fills project_id where it is null, so assignments made in the UI are kept.
-- Requires 901 first (needs sql/008_projects.sql applied):
-- psql "$DATA_SOURCE_NAME" -f sql_mock/903_rf_projects.sql
BEGIN;
SET TRANSACTION ISOLATION LEVEL READ COMMITTED;

INSERT INTO projects(id,name,description,image_url) VALUES
('5d1f6a7e-0c1b-4b8e-9a51-7c2f1e3d9a01'::uuid,'Dilution refrigerator','Final-year cryogenics build: the fridge, its readout and the parts installed in it.',
 (SELECT metadata->'image_urls'->>0 FROM parts WHERE sku = 'RF-91020709')),
('5d1f6a7e-0c1b-4b8e-9a51-7c2f1e3d9a02'::uuid,'Temperature control','Peltier and heater control loop driven by a Raspberry Pi.',
 (SELECT metadata->'image_urls'->>0 FROM parts WHERE sku = 'RF-C80B0755')),
('5d1f6a7e-0c1b-4b8e-9a51-7c2f1e3d9a03'::uuid,'RF filter bench','Low-pass, high-pass and band-pass filters for the signal chain.',
 NULL)
ON CONFLICT (id) DO NOTHING;

UPDATE parts SET project_id = '5d1f6a7e-0c1b-4b8e-9a51-7c2f1e3d9a01'::uuid
WHERE project_id IS NULL AND sku IN ('RF-91020709','RF-66DBC7C3');

UPDATE parts SET project_id = '5d1f6a7e-0c1b-4b8e-9a51-7c2f1e3d9a02'::uuid
WHERE project_id IS NULL AND sku IN ('RF-C80B0755','RF-AA289603','RF-1435B675','RF-1E8BF76D');

UPDATE parts SET project_id = '5d1f6a7e-0c1b-4b8e-9a51-7c2f1e3d9a03'::uuid
WHERE project_id IS NULL AND sku LIKE 'RF-%' AND (name ILIKE '%filter%' OR description ILIKE '%filter%');

-- Items follow their part's project
UPDATE inventory_items i SET project_id = p.project_id
FROM parts p
WHERE p.id = i.part_id AND i.project_id IS NULL
  AND p.project_id IN ('5d1f6a7e-0c1b-4b8e-9a51-7c2f1e3d9a01'::uuid,'5d1f6a7e-0c1b-4b8e-9a51-7c2f1e3d9a02'::uuid,'5d1f6a7e-0c1b-4b8e-9a51-7c2f1e3d9a03'::uuid);

-- Items installed anywhere inside a dilution refrigerator belong to that build,
-- even when their unit is General (e.g. its adapters and cables)
WITH RECURSIVE inside AS (
    SELECT c.component_item_id AS id
    FROM item_components c JOIN inventory_items fridge ON fridge.id = c.parent_item_id
    JOIN parts p ON p.id = fridge.part_id
    WHERE c.removed_at IS NULL AND p.sku = 'RF-91020709'
    UNION
    SELECT c.component_item_id FROM item_components c JOIN inside ON inside.id = c.parent_item_id
    WHERE c.removed_at IS NULL
)
UPDATE inventory_items i SET project_id = '5d1f6a7e-0c1b-4b8e-9a51-7c2f1e3d9a01'::uuid
FROM inside, parts p
WHERE i.id = inside.id AND p.id = i.part_id AND p.project_id IS NULL AND i.project_id IS NULL;

COMMIT;
