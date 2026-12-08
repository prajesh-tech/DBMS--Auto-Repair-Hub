// Single source of truth for the generic first-run / newly-created / reset temporary password.
// Users with this password have must_change_password = TRUE and are forced to change it on login.
const DEFAULT_ADMIN_PASSWORD = 'ChangeMe@123';

module.exports = {
    DEFAULT_ADMIN_PASSWORD
};
