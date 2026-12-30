USE smart_move;

CREATE TABLE IF NOT EXISTS saved_routes (
    user_id INT NOT NULL,
    route_id INT NOT NULL,
    PRIMARY KEY (user_id, route_id),
    FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE,
    FOREIGN KEY (route_id) REFERENCES routes(route_id) ON DELETE CASCADE
);
SHOW TABLES;