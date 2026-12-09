CREATE TABLE IF NOT EXISTS Item (
    item_id INTEGER PRIMARY KEY,
    item_name TEXT NOT NULL,
    category TEXT NOT NULL,
    image TEXT,
);

CREATE TABLE IF NOT EXISTS Item_Variant (
    variant_id INTEGER PRIMARY KEY,
    item_id INTEGER NOT NULL,
    variant TEXT NOT NULL,
    price TEXT NOT NULL,
    FOREIGN KEY (item_id) REFERENCES Item(item_id)
);

CREATE TABLE IF NOT EXISTS Orders (
    order_id INTEGER PRIMARY KEY,
    date TEXT NOT NULL,
    time TEXT NOT NULL,
    total TEXT NOT NULL,
    discount TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS Order_Details (
    detail_id INTEGER PRIMARY KEY,
    order_id INT NOT NULL,
    variant_id INT NOT NULL,
    quantity INT NOT NULL,
    FOREIGN KEY (order_id) REFERENCES Orders(order_id),
    FOREIGN KEY (variant_id) REFERENCES Item_Variant(variant_id)
);

DROP TABLE User;

CREATE TABLE IF NOT EXISTS Users (
    user_id INT PRIMARY KEY,
    username TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('admin', 'cashier'))
);

-- ALTER TABLE Item ADD image TEXT;

SELECT i.item_id, i.item_name, i.category, i.image, v.variant_id, v.variant, v.price
FROM Item i
LEFT JOIN Item_Variant v ON (v.item_id = i.item_id)
WHERE i.item_name LIKE '%c%'
ORDER BY i.item_id, v.variant_id;