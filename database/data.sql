INSERT INTO Item (item_name, category, image) VALUES
('Chicken Kottu', 'food', '/food/img1.jpeg'),
('Chicken Fried Rice', 'food', '/food/img2.jpg');

INSERT INTO Item_Variant (item_id, variant, price) VALUES
(1, 'half', '700'),
(1, 'large', '1150'),
(2, 'half', '800'),
(2, 'large', '1300');

INSERT INTO Users (username, password_hash, "role") VALUES
('Deshan', '$argon2id$v=19$m=19456,t=2,p=1$1dCTsPq2kUGMTmSLCQ33Gw$mHN77/vGWa9fVh4j9ETkv+uwphH8K0aojBuqdUM7/Pk', 'admin');