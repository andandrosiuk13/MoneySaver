-- Захист від перебору паролів: невдалі спроби входу з однієї адреси.
CREATE TABLE login_attempts (
  ip  TEXT NOT NULL,
  at  INTEGER NOT NULL -- unix-секунди
);
CREATE INDEX login_attempts_ip ON login_attempts(ip, at);
