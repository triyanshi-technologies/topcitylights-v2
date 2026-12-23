-- Company defaults from https://topcitylights.com/. Only fills what is blank or still the original default.
UPDATE company_settings SET
  crm_name     = CASE WHEN crm_name = 'TopCity Light CRM' THEN 'TopCity Lighting CRM' ELSE crm_name END,
  logo_url     = coalesce(logo_url, 'https://topcitylights.com/wp-content/uploads/2024/03/topcity-lighting-manufacturer-exporter-logo.jpg'),
  legal_name   = coalesce(legal_name, 'TOPCITY GROUP LIMITED'),
  website      = coalesce(website, 'https://topcitylights.com/'),
  email        = coalesce(email, 'info@topcitylights.com'),
  phone        = coalesce(phone, '+86 20 3751 4986'),
  timezone     = CASE WHEN timezone = 'Asia/Kolkata' THEN 'Asia/Shanghai' ELSE timezone END;

-- The address goes in as a whole, so it never mixes with one entered by hand.
UPDATE company_settings SET
  address      = 'Building 2, No.65 Dabu Road, Qinghu, Junhe, Baiyun District',
  city         = 'Guangzhou',
  state        = 'Guangdong',
  postal_code  = '510440',
  country_code = 'CN'
WHERE num_nonnulls(address, city, state, postal_code, country_code) = 0;
