-- The company is in Guangzhou: China time is the default. A zone chosen by hand stays.
ALTER TABLE "company_settings" ALTER COLUMN "timezone" SET DEFAULT 'Asia/Shanghai';
UPDATE company_settings SET timezone = 'Asia/Shanghai' WHERE timezone = 'Asia/Kolkata';
