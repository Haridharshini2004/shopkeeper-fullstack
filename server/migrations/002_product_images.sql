-- Either a path under /uploads/ (an image uploaded by an admin) or an https URL.
ALTER TABLE products ADD COLUMN image_url text;
ALTER TABLE products ADD CONSTRAINT products_image_url_check
  CHECK (image_url IS NULL OR length(image_url) <= 500);
