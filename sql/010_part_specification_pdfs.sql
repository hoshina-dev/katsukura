-- Up to 10 specification PDF URLs per unit, replacing the single URL column.
ALTER TABLE parts DROP CONSTRAINT parts_specification_pdf_url_check;

ALTER TABLE parts
    ALTER COLUMN specification_pdf_url TYPE text[]
    USING CASE
        WHEN specification_pdf_url IS NULL THEN NULL
        ELSE ARRAY[specification_pdf_url]
    END;

ALTER TABLE parts RENAME COLUMN specification_pdf_url TO specification_pdf_urls;

-- CHECK cannot use a subquery; this helper keeps the 1–10 / non-blank rules.
CREATE OR REPLACE FUNCTION specification_pdf_urls_ok(urls text[])
RETURNS boolean
LANGUAGE sql
IMMUTABLE
AS $$
    SELECT urls IS NULL
        OR (
            cardinality(urls) BETWEEN 1 AND 10
            AND NOT EXISTS (
                SELECT 1
                FROM unnest(urls) AS u(url)
                WHERE btrim(url) = ''
            )
        );
$$;

ALTER TABLE parts ADD CONSTRAINT parts_specification_pdf_urls_check
    CHECK (specification_pdf_urls_ok(specification_pdf_urls));
