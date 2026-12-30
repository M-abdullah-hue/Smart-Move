ALTER TABLE users
ADD COLUMN password_hash VARCHAR(255) NOT NULL;

ALTER TABLE users
ADD UNIQUE (email);

SELECT user_id, email, password_hash
FROM users;