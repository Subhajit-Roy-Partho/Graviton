-- ===================================================================================
-- SCRIPT: Secure User Provisioning
-- PURPOSE: Create a Stored Procedure for JIT Sync to lock down table permissions.
-- LOCATION: Graviton/database/01_secure_jit.sql
-- ===================================================================================

-- 1. Create the Stored Procedure
-- This procedure encapsulates the logic to Add or Update a user securely.
CREATE OR REPLACE PROCEDURE sync_oci_user(
    p_oci_id IN VARCHAR2,
    p_username IN VARCHAR2,
    p_name IN VARCHAR2,
    p_role IN VARCHAR2
) AS
BEGIN
    MERGE INTO users u
    USING (SELECT p_oci_id AS oid FROM dual) t
    ON (u.oci_id = t.oid)
    WHEN MATCHED THEN
        UPDATE SET 
            name = p_name, 
            role = p_role, 
            updated_at = CURRENT_TIMESTAMP
    WHEN NOT MATCHED THEN
        INSERT (id, username, name, role, oci_id, created_at)
        VALUES (p_oci_id, p_username, p_name, p_role, p_oci_id, CURRENT_TIMESTAMP);
    
    COMMIT;
END;
/

-- 2. Security Permissions (Best Practice)
-- If you use a dedicated app user (e.g., 'graviton_app'), run these:

-- Allow the app to run this specific logic
GRANT EXECUTE ON sync_oci_user TO student_app_role;

-- REVOKE direct table "write" access so the app cannot do arbitrary edits
-- (Only READ is allowed directly, WRITES must go through procedures)
REVOKE INSERT, UPDATE, DELETE ON users FROM student_app_role;
GRANT SELECT ON users TO student_app_role;
