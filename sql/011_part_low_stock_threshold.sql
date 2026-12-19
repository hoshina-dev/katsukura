-- Per-unit level at or below which available stock raises a warning. 0 means
-- warn only once nothing is free.
ALTER TABLE parts ADD COLUMN low_stock_threshold integer NOT NULL DEFAULT 0;

ALTER TABLE parts ADD CONSTRAINT parts_low_stock_threshold_non_negative
    CHECK (low_stock_threshold >= 0);