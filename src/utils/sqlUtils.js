/** Escape SQL LIKE wildcards (% and _) and the backslash escape character. */
const escapeLike = (value) => String(value).replace(/[\\%_]/g, '\\$&');

module.exports = { escapeLike };
