-- Catalog search: name/SKU "contains" (ILIKE '%q%') uses these for 3+ character terms
-- (a BitmapOr of the two) instead of scanning every product.
CREATE INDEX products_name_trgm_idx ON products USING gin (name extensions.gin_trgm_ops);
CREATE INDEX products_sku_trgm_idx  ON products USING gin (sku  extensions.gin_trgm_ops);
