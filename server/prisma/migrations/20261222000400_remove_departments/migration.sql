-- Without departments, the department data scopes go too: those roles now see every customer.
UPDATE roles SET data_scope = 'ALL' WHERE data_scope IN ('DEPT', 'DEPT_TREE');
UPDATE roles SET permissions = array_remove(permissions, 'department.manage');

ALTER TABLE users DROP COLUMN department_id;
DROP TABLE departments;

ALTER TABLE roles ALTER COLUMN data_scope DROP DEFAULT;
ALTER TYPE "DataScope" RENAME TO "DataScope_old";
CREATE TYPE "DataScope" AS ENUM ('OWN', 'ALL');
ALTER TABLE roles ALTER COLUMN data_scope TYPE "DataScope" USING data_scope::text::"DataScope";
ALTER TABLE roles ALTER COLUMN data_scope SET DEFAULT 'OWN';
DROP TYPE "DataScope_old";
