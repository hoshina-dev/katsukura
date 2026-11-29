-- Public URL of the unit's specification PDF in object storage, like metadata.image_urls.
ALTER TABLE parts ADD COLUMN specification_pdf_url text
    CHECK (specification_pdf_url IS NULL OR btrim(specification_pdf_url) <> '');
