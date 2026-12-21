-- MySQL dump 10.13  Distrib 8.0.46, for Linux (x86_64)
--
-- Host: localhost    Database: ph_t_1
-- ------------------------------------------------------
-- Server version	8.0.46-0ubuntu0.24.04.6

/*!40101 SET @OLD_CHARACTER_SET_CLIENT=@@CHARACTER_SET_CLIENT */;
/*!40101 SET @OLD_CHARACTER_SET_RESULTS=@@CHARACTER_SET_RESULTS */;
/*!40101 SET @OLD_COLLATION_CONNECTION=@@COLLATION_CONNECTION */;
/*!50503 SET NAMES utf8mb4 */;
/*!40103 SET @OLD_TIME_ZONE=@@TIME_ZONE */;
/*!40103 SET TIME_ZONE='+00:00' */;
/*!40014 SET @OLD_UNIQUE_CHECKS=@@UNIQUE_CHECKS, UNIQUE_CHECKS=0 */;
/*!40014 SET @OLD_FOREIGN_KEY_CHECKS=@@FOREIGN_KEY_CHECKS, FOREIGN_KEY_CHECKS=0 */;
/*!40101 SET @OLD_SQL_MODE=@@SQL_MODE, SQL_MODE='NO_AUTO_VALUE_ON_ZERO' */;
/*!40111 SET @OLD_SQL_NOTES=@@SQL_NOTES, SQL_NOTES=0 */;

--
-- Table structure for table `AppSettings`
--

DROP TABLE IF EXISTS `AppSettings`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `AppSettings` (
  `setting_key` varchar(100) NOT NULL,
  `setting_value` decimal(10,2) NOT NULL,
  PRIMARY KEY (`setting_key`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `AppSettings`
--

LOCK TABLES `AppSettings` WRITE;
/*!40000 ALTER TABLE `AppSettings` DISABLE KEYS */;
INSERT INTO `AppSettings` VALUES ('daily_check_limit',160000.00),('reminder_repeat_minutes',90.00),('reminder_start_minute',1200.00);
/*!40000 ALTER TABLE `AppSettings` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `Batches`
--

DROP TABLE IF EXISTS `Batches`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `Batches` (
  `batch_id` int NOT NULL AUTO_INCREMENT,
  `prod_id` int NOT NULL,
  `batch_number` varchar(50) NOT NULL,
  `unit_bought_price` decimal(10,2) NOT NULL,
  `unit_sell_price` decimal(10,2) NOT NULL,
  `expiry_date` date NOT NULL,
  `current_stock` decimal(10,4) NOT NULL,
  `is_active` tinyint(1) NOT NULL DEFAULT '1',
  PRIMARY KEY (`batch_id`),
  KEY `prod_id` (`prod_id`),
  CONSTRAINT `Batches_ibfk_1` FOREIGN KEY (`prod_id`) REFERENCES `Product` (`prod_id`)
) ENGINE=InnoDB AUTO_INCREMENT=7 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `Batches`
--

LOCK TABLES `Batches` WRITE;
/*!40000 ALTER TABLE `Batches` DISABLE KEYS */;
INSERT INTO `Batches` VALUES (1,1,'TST-PCM-001',3.00,5.00,'2028-06-30',3945.0000,1),(2,2,'TST-AMX-001',14.00,20.00,'2028-03-31',2705.0000,1),(3,3,'TST-CTZ-001',6.00,10.00,'2028-09-30',2571.0000,1),(4,4,'TST-MLK-001',850.00,1000.00,'2028-01-31',415.0000,1),(5,5,'TST-WTR-001',70.00,100.00,'2027-12-31',961.0000,1),(6,6,'TST-TP-001',180.00,250.00,'2029-12-31',22.0000,1);
/*!40000 ALTER TABLE `Batches` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `Expens`
--

DROP TABLE IF EXISTS `Expens`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `Expens` (
  `exp_id` int NOT NULL AUTO_INCREMENT,
  `name` varchar(400) NOT NULL,
  `company` varchar(150) DEFAULT NULL,
  `invoice_number` varchar(50) DEFAULT NULL,
  `credit_period_days` int DEFAULT NULL,
  `due_date` date DEFAULT NULL,
  `cash_pay_date` date DEFAULT NULL,
  `cash_paid_date` date DEFAULT NULL,
  `price` decimal(10,2) NOT NULL,
  `exp_time` time NOT NULL,
  `exp_date` date NOT NULL,
  `note` text,
  `user_id` int NOT NULL,
  `payment_method` enum('CASH','CHECK') NOT NULL DEFAULT 'CASH',
  `check_number` varchar(30) DEFAULT NULL,
  `check_issued_date` date DEFAULT NULL,
  `check_due_date` date DEFAULT NULL,
  PRIMARY KEY (`exp_id`),
  KEY `user_id` (`user_id`),
  KEY `idx_expens_check_issued_date` (`payment_method`,`check_issued_date`),
  KEY `idx_expens_cash_pay` (`payment_method`,`cash_pay_date`),
  KEY `idx_expens_cash_paid` (`payment_method`,`cash_paid_date`),
  CONSTRAINT `Expens_ibfk_1` FOREIGN KEY (`user_id`) REFERENCES `Users` (`user_id`)
) ENGINE=InnoDB AUTO_INCREMENT=38 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `Expens`
--

LOCK TABLES `Expens` WRITE;
/*!40000 ALTER TABLE `Expens` DISABLE KEYS */;
INSERT INTO `Expens` VALUES (1,'Cash bill',NULL,NULL,NULL,NULL,NULL,NULL,2500.00,'10:00:00','2026-12-19','Electricity bill',1,'CASH',NULL,NULL,NULL),(2,'Cash bill',NULL,NULL,NULL,NULL,'2026-12-21',NULL,4000.00,'10:00:00','2026-12-19','Agent stock, pay later (still owed)',1,'CASH',NULL,NULL,NULL),(3,'Cash bill',NULL,NULL,NULL,NULL,NULL,NULL,5000.00,'10:00:00','2026-12-18','Staff salary advance',1,'CASH',NULL,NULL,NULL),(4,'Cash bill',NULL,NULL,NULL,NULL,NULL,NULL,6500.00,'10:00:00','2026-12-17','Shop rent, part payment',1,'CASH',NULL,NULL,NULL),(5,'Cash bill',NULL,NULL,NULL,NULL,NULL,NULL,7000.00,'10:00:00','2026-12-14','Cleaning and shop supplies',1,'CASH',NULL,NULL,NULL),(6,'Cash bill',NULL,NULL,NULL,NULL,'2026-12-15','2026-12-15',2000.00,'10:00:00','2026-12-13','Agent stock, paid later',1,'CASH',NULL,NULL,NULL),(7,'Cash bill',NULL,NULL,NULL,NULL,NULL,NULL,1500.00,'10:00:00','2026-12-12','Tea and snacks',1,'CASH',NULL,NULL,NULL),(8,'Cash bill',NULL,NULL,NULL,NULL,NULL,NULL,1200.00,'10:00:00','2026-12-10','Repairs',1,'CASH',NULL,NULL,NULL),(9,'Cash bill',NULL,NULL,NULL,NULL,NULL,NULL,800.00,'10:00:00','2026-12-09','Utilities',1,'CASH',NULL,NULL,NULL),(10,'Cash bill',NULL,NULL,NULL,NULL,NULL,NULL,2500.00,'10:00:00','2026-12-08','Packaging',1,'CASH',NULL,NULL,NULL),(11,'Cash bill',NULL,NULL,NULL,NULL,NULL,NULL,9000.00,'10:00:00','2026-12-05','Transport',1,'CASH',NULL,NULL,NULL),(12,'Cash bill',NULL,NULL,NULL,NULL,NULL,NULL,3500.00,'10:00:00','2026-12-04','Packaging',1,'CASH',NULL,NULL,NULL),(13,'Cash bill',NULL,NULL,NULL,NULL,NULL,NULL,2500.00,'10:00:00','2026-12-03','Cleaning',1,'CASH',NULL,NULL,NULL),(14,'Cash bill',NULL,NULL,NULL,NULL,NULL,NULL,2500.00,'10:00:00','2026-12-01','Packaging',1,'CASH',NULL,NULL,NULL),(15,'Cash bill',NULL,NULL,NULL,NULL,NULL,NULL,9000.00,'10:00:00','2026-11-14','Cleaning',1,'CASH',NULL,NULL,NULL),(16,'Cash bill',NULL,NULL,NULL,NULL,NULL,NULL,3500.00,'10:00:00','2026-11-14','Utilities',1,'CASH',NULL,NULL,NULL),(17,'Cash bill',NULL,NULL,NULL,NULL,NULL,NULL,3500.00,'10:00:00','2026-10-15','Packaging',1,'CASH',NULL,NULL,NULL),(18,'Cash bill',NULL,NULL,NULL,NULL,NULL,NULL,3500.00,'10:00:00','2026-10-15','Packaging',1,'CASH',NULL,NULL,NULL),(19,'Cash bill',NULL,NULL,NULL,NULL,NULL,NULL,800.00,'10:00:00','2026-08-16','Utilities',1,'CASH',NULL,NULL,NULL),(20,'Cash bill',NULL,NULL,NULL,NULL,NULL,NULL,800.00,'10:00:00','2026-08-16','Repairs',1,'CASH',NULL,NULL,NULL),(21,'Cash bill',NULL,NULL,NULL,NULL,NULL,NULL,1800.00,'10:00:00','2026-07-17','Transport',1,'CASH',NULL,NULL,NULL),(22,'Cash bill',NULL,NULL,NULL,NULL,NULL,NULL,2500.00,'10:00:00','2026-07-17','Cleaning',1,'CASH',NULL,NULL,NULL),(23,'Cash bill',NULL,NULL,NULL,NULL,NULL,NULL,2500.00,'10:00:00','2026-06-17','Utilities',1,'CASH',NULL,NULL,NULL),(24,'Cash bill',NULL,NULL,NULL,NULL,NULL,NULL,800.00,'10:00:00','2026-06-17','Cleaning',1,'CASH',NULL,NULL,NULL),(25,'Cash bill',NULL,NULL,NULL,NULL,NULL,NULL,9000.00,'10:00:00','2026-05-18','Repairs',1,'CASH',NULL,NULL,NULL),(26,'Cash bill',NULL,NULL,NULL,NULL,NULL,NULL,2500.00,'10:00:00','2026-05-18','Utilities',1,'CASH',NULL,NULL,NULL),(27,'Cash bill',NULL,NULL,NULL,NULL,NULL,NULL,9000.00,'10:00:00','2026-04-18','Repairs',1,'CASH',NULL,NULL,NULL),(28,'Cash bill',NULL,NULL,NULL,NULL,NULL,NULL,800.00,'10:00:00','2026-03-19','Transport',1,'CASH',NULL,NULL,NULL),(29,'Cash bill',NULL,NULL,NULL,NULL,NULL,NULL,1800.00,'10:00:00','2026-02-17','Transport',1,'CASH',NULL,NULL,NULL),(30,'Cash bill',NULL,NULL,NULL,NULL,NULL,NULL,3500.00,'10:00:00','2026-02-17','Cleaning',1,'CASH',NULL,NULL,NULL),(31,'Cash bill',NULL,NULL,NULL,NULL,NULL,NULL,30000.00,'10:00:00','2026-10-15','Large repair (test loss month)',1,'CASH',NULL,NULL,NULL),(32,'Cash bill',NULL,NULL,NULL,NULL,NULL,NULL,30000.00,'10:00:00','2026-07-17','Large repair (test loss month)',1,'CASH',NULL,NULL,NULL),(33,'Cash bill',NULL,NULL,NULL,NULL,NULL,NULL,30000.00,'10:00:00','2026-04-18','Large repair (test loss month)',1,'CASH',NULL,NULL,NULL),(34,'Credit bill','Hemas Pharmaceuticals','INV-HP-2201',30,'2026-12-29',NULL,NULL,20000.00,'10:00:00','2026-11-29','Monthly stock, split in 4 cheques',1,'CHECK',NULL,NULL,NULL),(35,'Credit bill','Cipla Lanka','INV-CL-884',14,'2026-12-23',NULL,NULL,9000.00,'10:00:00','2026-12-09','Antibiotic order',1,'CHECK',NULL,NULL,NULL),(36,'Other','City Electricals','INV-CE-77',0,'2026-12-13',NULL,NULL,7000.00,'10:00:00','2026-12-13','Generator repair',1,'CHECK',NULL,NULL,NULL),(37,'Credit bill','Hemas Pharmaceuticals','INV-HP-1990',30,'2026-09-10',NULL,NULL,40000.00,'10:00:00','2026-08-11','Old order (earlier months)',1,'CHECK',NULL,NULL,NULL);
/*!40000 ALTER TABLE `Expens` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `Expense_Checks`
--

DROP TABLE IF EXISTS `Expense_Checks`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `Expense_Checks` (
  `check_id` int NOT NULL AUTO_INCREMENT,
  `exp_id` int NOT NULL,
  `amount` decimal(10,2) NOT NULL,
  `planned_date` date NOT NULL,
  `status` enum('ALLOCATED','ISSUED') NOT NULL DEFAULT 'ALLOCATED',
  `check_number` varchar(30) DEFAULT NULL,
  `issued_date` date DEFAULT NULL,
  `handed_over_date` date DEFAULT NULL,
  `check_due_date` date DEFAULT NULL,
  PRIMARY KEY (`check_id`),
  KEY `exp_id` (`exp_id`),
  KEY `idx_expense_checks_planned` (`status`,`planned_date`),
  KEY `idx_expense_checks_issued` (`status`,`issued_date`),
  CONSTRAINT `Expense_Checks_ibfk_1` FOREIGN KEY (`exp_id`) REFERENCES `Expens` (`exp_id`) ON DELETE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=10 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `Expense_Checks`
--

LOCK TABLES `Expense_Checks` WRITE;
/*!40000 ALTER TABLE `Expense_Checks` DISABLE KEYS */;
INSERT INTO `Expense_Checks` VALUES (1,34,8000.00,'2026-11-29','ISSUED','CHK-100201','2026-11-29','2026-11-30','2026-12-18'),(2,34,4000.00,'2026-11-29','ISSUED','CHK-100202','2026-11-29','2026-11-30','2026-12-17'),(3,34,5000.00,'2026-11-29','ISSUED','CHK-100203','2026-11-29',NULL,'2026-12-16'),(4,34,3000.00,'2026-12-19','ALLOCATED',NULL,NULL,NULL,NULL),(5,35,3000.00,'2026-12-09','ISSUED','CHK-200411','2026-12-09','2026-12-10','2026-12-19'),(6,35,6000.00,'2026-12-09','ISSUED','CHK-200412','2026-12-09',NULL,'2026-12-20'),(7,36,7000.00,'2026-12-13','ISSUED','CHK-300090','2026-12-13',NULL,NULL),(8,37,25000.00,'2026-08-11','ISSUED','CHK-090001','2026-08-11',NULL,'2026-10-20'),(9,37,15000.00,'2026-08-11','ISSUED','CHK-090002','2026-08-11',NULL,'2026-09-15');
/*!40000 ALTER TABLE `Expense_Checks` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `Medicines`
--

DROP TABLE IF EXISTS `Medicines`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `Medicines` (
  `prod_id` int NOT NULL,
  `brand_name` varchar(100) NOT NULL,
  `form` varchar(50) NOT NULL,
  `strength` varchar(50) NOT NULL,
  PRIMARY KEY (`prod_id`),
  CONSTRAINT `Medicines_ibfk_1` FOREIGN KEY (`prod_id`) REFERENCES `Product` (`prod_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `Medicines`
--

LOCK TABLES `Medicines` WRITE;
/*!40000 ALTER TABLE `Medicines` DISABLE KEYS */;
INSERT INTO `Medicines` VALUES (1,'Panadol','Tablet','500mg'),(2,'Amoxil','Capsule','500mg'),(3,'Zyrtec','Tablet','10mg');
/*!40000 ALTER TABLE `Medicines` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `Order_Details`
--

DROP TABLE IF EXISTS `Order_Details`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `Order_Details` (
  `order_detail_id` bigint NOT NULL AUTO_INCREMENT,
  `order_id` bigint NOT NULL,
  `batch_id` int NOT NULL,
  `bought_quantity` decimal(10,4) NOT NULL,
  `unit_sell_price` decimal(10,2) NOT NULL,
  PRIMARY KEY (`order_detail_id`),
  KEY `order_id` (`order_id`),
  KEY `batch_id` (`batch_id`),
  CONSTRAINT `Order_Details_ibfk_1` FOREIGN KEY (`order_id`) REFERENCES `Orders` (`order_id`),
  CONSTRAINT `Order_Details_ibfk_2` FOREIGN KEY (`batch_id`) REFERENCES `Batches` (`batch_id`)
) ENGINE=InnoDB AUTO_INCREMENT=92 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `Order_Details`
--

LOCK TABLES `Order_Details` WRITE;
/*!40000 ALTER TABLE `Order_Details` DISABLE KEYS */;
INSERT INTO `Order_Details` VALUES (1,1,6,25.0000,250.00),(2,2,4,7.0000,1000.00),(3,3,1,25.0000,5.00),(4,4,1,29.0000,5.00),(5,5,4,8.0000,1000.00),(6,6,4,4.0000,1000.00),(7,7,5,83.0000,100.00),(8,8,1,50.0000,5.00),(9,9,6,78.0000,250.00),(10,10,6,58.0000,250.00),(11,11,1,61.0000,5.00),(12,12,3,44.0000,10.00),(13,13,1,66.0000,5.00),(14,14,4,7.0000,1000.00),(15,15,4,11.0000,1000.00),(16,16,1,26.0000,5.00),(17,17,4,8.0000,1000.00),(18,18,3,67.0000,10.00),(19,19,6,28.0000,250.00),(20,20,1,84.0000,5.00),(21,21,4,4.0000,1000.00),(22,22,6,51.0000,250.00),(23,23,5,15.0000,100.00),(24,24,4,11.0000,1000.00),(25,25,4,10.0000,1000.00),(26,26,4,3.0000,1000.00),(27,27,4,7.0000,1000.00),(28,28,6,63.0000,250.00),(29,29,2,21.0000,20.00),(30,30,3,33.0000,10.00),(31,31,5,75.0000,100.00),(32,32,4,5.0000,1000.00),(33,33,1,54.0000,5.00),(34,34,2,23.0000,20.00),(35,35,5,54.0000,100.00),(36,36,6,60.0000,250.00),(37,37,3,18.0000,10.00),(38,38,4,5.0000,1000.00),(39,39,2,11.0000,20.00),(40,40,1,59.0000,5.00),(41,41,1,16.0000,5.00),(42,42,3,36.0000,10.00),(43,43,4,4.0000,1000.00),(44,44,5,50.0000,100.00),(45,45,4,4.0000,1000.00),(46,46,2,60.0000,20.00),(47,47,4,2.0000,1000.00),(48,48,4,9.0000,1000.00),(49,49,3,35.0000,10.00),(50,50,4,3.0000,1000.00),(51,51,1,62.0000,5.00),(52,52,1,90.0000,5.00),(53,53,2,84.0000,20.00),(54,54,1,60.0000,5.00),(55,55,5,39.0000,100.00),(56,56,3,61.0000,10.00),(57,57,5,28.0000,100.00),(58,58,1,68.0000,5.00),(59,59,3,18.0000,10.00),(60,60,2,66.0000,20.00),(61,61,1,76.0000,5.00),(62,62,4,11.0000,1000.00),(63,63,4,7.0000,1000.00),(64,64,1,69.0000,5.00),(65,65,3,87.0000,10.00),(66,66,4,5.0000,1000.00),(67,67,4,5.0000,1000.00),(68,68,5,60.0000,100.00),(69,69,4,20.0000,1000.00),(70,70,5,40.0000,100.00),(71,71,5,30.0000,100.00),(72,72,4,9.0000,1000.00),(73,73,5,20.0000,100.00),(74,74,5,10.0000,100.00),(75,75,4,10.0000,1000.00),(76,75,5,20.0000,100.00),(77,76,6,10.0000,250.00),(78,76,5,10.0000,100.00),(79,77,4,1.0000,1000.00),(80,77,1,100.0000,5.00),(81,78,1,20.0000,5.00),(82,79,4,5.0000,1000.00),(83,79,5,3.0000,100.00),(84,80,6,4.0000,250.00),(85,80,1,40.0000,5.00),(86,81,2,30.0000,20.00),(87,81,3,20.0000,10.00),(88,82,5,2.0000,100.00),(89,83,4,10.0000,1000.00),(90,84,3,10.0000,10.00),(91,85,6,1.0000,250.00);
/*!40000 ALTER TABLE `Order_Details` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `Orders`
--

DROP TABLE IF EXISTS `Orders`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `Orders` (
  `order_id` bigint NOT NULL AUTO_INCREMENT,
  `order_date` date NOT NULL,
  `order_time` time NOT NULL,
  `total_amount` decimal(10,2) NOT NULL,
  `payment_method` varchar(20) NOT NULL,
  `order_status` varchar(20) NOT NULL,
  `discount` decimal(10,2) NOT NULL DEFAULT '0.00',
  `amount_paid` decimal(10,2) DEFAULT NULL,
  `customer_name` varchar(100) DEFAULT NULL,
  `customer_mobile` varchar(20) DEFAULT NULL,
  `user_id` int NOT NULL,
  PRIMARY KEY (`order_id`),
  KEY `user_id` (`user_id`),
  CONSTRAINT `Orders_ibfk_1` FOREIGN KEY (`user_id`) REFERENCES `Users` (`user_id`)
) ENGINE=InnoDB AUTO_INCREMENT=86 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `Orders`
--

LOCK TABLES `Orders` WRITE;
/*!40000 ALTER TABLE `Orders` DISABLE KEYS */;
INSERT INTO `Orders` VALUES (1,'2026-02-17','11:00:00',6250.00,'card','completed',0.00,6250.00,NULL,NULL,1),(2,'2026-02-17','13:00:00',7000.00,'cash','completed',0.00,7000.00,NULL,NULL,1),(3,'2026-02-17','18:45:00',125.00,'card','completed',0.00,125.00,NULL,NULL,1),(4,'2026-03-19','09:45:00',145.00,'cash','completed',0.00,200.00,NULL,NULL,1),(5,'2026-03-19','13:00:00',8000.00,'cash','completed',0.00,8000.00,NULL,NULL,1),(6,'2026-03-19','13:15:00',4000.00,'card','completed',0.00,4000.00,NULL,NULL,1),(7,'2026-03-19','13:45:00',8300.00,'cash','completed',0.00,8300.00,NULL,NULL,1),(8,'2026-03-19','20:00:00',250.00,'card','completed',0.00,250.00,NULL,NULL,1),(9,'2026-03-19','20:00:00',19500.00,'cash','completed',0.00,19500.00,NULL,NULL,1),(10,'2026-04-18','09:30:00',14500.00,'card','completed',0.00,14500.00,NULL,NULL,1),(11,'2026-04-18','09:30:00',305.00,'cash','completed',0.00,400.00,NULL,NULL,1),(12,'2026-04-18','12:15:00',440.00,'qr','completed',0.00,440.00,NULL,NULL,1),(13,'2026-04-18','12:30:00',330.00,'card','completed',0.00,330.00,NULL,NULL,1),(14,'2026-04-18','13:00:00',7000.00,'cash','completed',0.00,7000.00,NULL,NULL,1),(15,'2026-04-18','19:15:00',11000.00,'cash','completed',0.00,11000.00,NULL,NULL,1),(16,'2026-05-18','09:00:00',130.00,'cash','completed',0.00,200.00,NULL,NULL,1),(17,'2026-05-18','13:00:00',8000.00,'cash','completed',0.00,8000.00,NULL,NULL,1),(18,'2026-05-18','17:30:00',670.00,'cash','completed',0.00,700.00,NULL,NULL,1),(19,'2026-05-18','18:00:00',7000.00,'qr','completed',0.00,7000.00,NULL,NULL,1),(20,'2026-05-18','19:15:00',420.00,'cash','completed',0.00,500.00,NULL,NULL,1),(21,'2026-06-17','13:00:00',4000.00,'cash','completed',0.00,4000.00,NULL,NULL,1),(22,'2026-06-17','14:15:00',12750.00,'cash','completed',0.00,12800.00,NULL,NULL,1),(23,'2026-06-17','14:30:00',1500.00,'cash','completed',0.00,1500.00,NULL,NULL,1),(24,'2026-07-17','12:00:00',11000.00,'qr','completed',0.00,11000.00,NULL,NULL,1),(25,'2026-07-17','13:00:00',10000.00,'cash','completed',0.00,10000.00,NULL,NULL,1),(26,'2026-07-17','13:15:00',3000.00,'cash','completed',0.00,3000.00,NULL,NULL,1),(27,'2026-07-17','13:45:00',7000.00,'cash','completed',0.00,7000.00,NULL,NULL,1),(28,'2026-07-17','20:15:00',15750.00,'cash','completed',0.00,15800.00,NULL,NULL,1),(29,'2026-08-16','09:15:00',420.00,'qr','completed',0.00,420.00,NULL,NULL,1),(30,'2026-08-16','10:00:00',330.00,'cash','completed',0.00,400.00,NULL,NULL,1),(31,'2026-08-16','11:30:00',7500.00,'cash','completed',0.00,7500.00,NULL,NULL,1),(32,'2026-08-16','13:00:00',5000.00,'cash','completed',0.00,5000.00,NULL,NULL,1),(33,'2026-08-16','15:45:00',270.00,'cash','completed',0.00,300.00,NULL,NULL,1),(34,'2026-08-16','19:15:00',460.00,'qr','completed',0.00,460.00,NULL,NULL,1),(35,'2026-08-16','19:15:00',5400.00,'cash','completed',0.00,5400.00,NULL,NULL,1),(36,'2026-09-15','11:30:00',15000.00,'cash','completed',0.00,15000.00,NULL,NULL,1),(37,'2026-09-15','12:45:00',180.00,'qr','completed',0.00,180.00,NULL,NULL,1),(38,'2026-09-15','13:00:00',5000.00,'cash','completed',0.00,5000.00,NULL,NULL,1),(39,'2026-09-15','15:15:00',220.00,'cash','completed',0.00,300.00,NULL,NULL,1),(40,'2026-09-15','18:00:00',295.00,'card','completed',0.00,295.00,NULL,NULL,1),(41,'2026-10-15','09:45:00',80.00,'qr','completed',0.00,80.00,NULL,NULL,1),(42,'2026-10-15','11:45:00',360.00,'qr','completed',0.00,360.00,NULL,NULL,1),(43,'2026-10-15','13:00:00',4000.00,'cash','completed',0.00,4000.00,NULL,NULL,1),(44,'2026-10-15','20:00:00',5000.00,'cash','completed',0.00,5000.00,NULL,NULL,1),(45,'2026-11-14','13:00:00',4000.00,'cash','completed',0.00,4000.00,NULL,NULL,1),(46,'2026-11-14','14:15:00',1200.00,'qr','completed',0.00,1200.00,NULL,NULL,1),(47,'2026-11-14','18:45:00',2000.00,'cash','completed',0.00,2000.00,NULL,NULL,1),(48,'2026-12-01','12:00:00',9000.00,'cash','completed',0.00,9000.00,NULL,NULL,1),(49,'2026-12-02','08:00:00',350.00,'cash','completed',0.00,400.00,NULL,NULL,1),(50,'2026-12-02','16:45:00',3000.00,'card','completed',0.00,3000.00,NULL,NULL,1),(51,'2026-12-03','12:45:00',310.00,'cash','completed',0.00,400.00,NULL,NULL,1),(52,'2026-12-04','08:45:00',450.00,'cash','completed',0.00,500.00,NULL,NULL,1),(53,'2026-12-04','11:15:00',1680.00,'card','completed',0.00,1680.00,NULL,NULL,1),(54,'2026-12-04','19:00:00',300.00,'cash','completed',0.00,300.00,NULL,NULL,1),(55,'2026-12-05','15:00:00',3900.00,'card','completed',0.00,3900.00,NULL,NULL,1),(56,'2026-12-05','16:00:00',610.00,'cash','completed',0.00,700.00,NULL,NULL,1),(57,'2026-12-06','15:00:00',2800.00,'cash','completed',0.00,2800.00,NULL,NULL,1),(58,'2026-12-06','19:00:00',340.00,'qr','completed',0.00,340.00,NULL,NULL,1),(59,'2026-12-07','15:45:00',180.00,'card','completed',0.00,180.00,NULL,NULL,1),(60,'2026-12-07','19:00:00',1320.00,'qr','completed',0.00,1320.00,NULL,NULL,1),(61,'2026-12-08','09:00:00',380.00,'card','completed',0.00,380.00,NULL,NULL,1),(62,'2026-12-08','17:30:00',11000.00,'cash','completed',0.00,11000.00,NULL,NULL,1),(63,'2026-12-09','11:30:00',7000.00,'card','completed',0.00,7000.00,NULL,NULL,1),(64,'2026-12-09','20:00:00',345.00,'cash','completed',0.00,400.00,NULL,NULL,1),(65,'2026-12-10','13:15:00',870.00,'card','completed',0.00,870.00,NULL,NULL,1),(66,'2026-12-11','12:45:00',5000.00,'qr','completed',0.00,5000.00,NULL,NULL,1),(67,'2026-12-11','14:30:00',5000.00,'cash','completed',0.00,5000.00,NULL,NULL,1),(68,'2026-12-12','11:00:00',6000.00,'cash','completed',0.00,6000.00,NULL,NULL,1),(69,'2026-12-13','12:00:00',20000.00,'card','completed',2000.00,18000.00,NULL,NULL,1),(70,'2026-12-14','09:40:00',4000.00,'cash','completed',0.00,4000.00,NULL,NULL,1),(71,'2026-12-14','16:20:00',3000.00,'card','completed',0.00,3000.00,NULL,NULL,1),(72,'2026-12-15','10:15:00',9000.00,'cash','completed',0.00,9000.00,NULL,NULL,1),(73,'2026-12-17','10:00:00',2000.00,'cash','completed',0.00,2000.00,NULL,NULL,1),(74,'2026-12-17','14:30:00',1000.00,'qr','completed',0.00,1000.00,NULL,NULL,1),(75,'2026-12-18','09:10:00',12000.00,'cash','completed',0.00,12000.00,NULL,NULL,1),(76,'2026-12-18','11:25:00',3500.00,'card','completed',0.00,3500.00,NULL,NULL,1),(77,'2026-12-18','15:50:00',1500.00,'qr','completed',0.00,1500.00,NULL,NULL,1),(78,'2026-12-19','09:05:00',100.00,'cash','completed',0.00,100.00,'Nimal Perera','0771234567',1),(79,'2026-12-19','09:30:00',5300.00,'cash','completed',0.00,5300.00,'Dilini Perera','0701234567',1),(80,'2026-12-19','10:20:00',1200.00,'card','completed',100.00,1100.00,NULL,NULL,1),(81,'2026-12-19','12:40:00',800.00,'qr','completed',0.00,800.00,NULL,NULL,1),(82,'2026-12-19','13:15:00',200.00,'cash','completed',0.00,200.00,NULL,NULL,1),(83,'2026-12-19','16:00:00',10000.00,'cash','cancelled',0.00,10000.00,NULL,NULL,1),(84,'2026-12-19','17:30:00',100.00,'card','completed',0.00,100.00,NULL,NULL,1),(85,'2026-12-19','19:05:00',250.00,'qr','completed',0.00,250.00,NULL,NULL,1);
/*!40000 ALTER TABLE `Orders` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `Product`
--

DROP TABLE IF EXISTS `Product`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `Product` (
  `prod_id` int NOT NULL AUTO_INCREMENT,
  `prod_type` char(3) NOT NULL,
  `name` varchar(100) NOT NULL,
  `reorder_level` decimal(10,4) NOT NULL,
  `expiry_warning_days` int NOT NULL,
  PRIMARY KEY (`prod_id`)
) ENGINE=InnoDB AUTO_INCREMENT=7 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `Product`
--

LOCK TABLES `Product` WRITE;
/*!40000 ALTER TABLE `Product` DISABLE KEYS */;
INSERT INTO `Product` VALUES (1,'med','Paracetamol',50.0000,60),(2,'med','Amoxicillin',50.0000,60),(3,'med','Cetirizine',50.0000,60),(4,'gro','Milk Powder 400g',50.0000,60),(5,'gro','Bottled Water 1L',50.0000,60),(6,'gro','Toothpaste 100g',50.0000,60);
/*!40000 ALTER TABLE `Product` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `Users`
--

DROP TABLE IF EXISTS `Users`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `Users` (
  `user_id` int NOT NULL AUTO_INCREMENT,
  `username` varchar(50) NOT NULL,
  `full_name` varchar(100) NOT NULL,
  `password_hash` varchar(255) NOT NULL,
  `role` enum('admin','pharmacist') NOT NULL DEFAULT 'pharmacist',
  PRIMARY KEY (`user_id`),
  UNIQUE KEY `uq_users_username` (`username`)
) ENGINE=InnoDB AUTO_INCREMENT=2 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `Users`
--

LOCK TABLES `Users` WRITE;
/*!40000 ALTER TABLE `Users` DISABLE KEYS */;
INSERT INTO `Users` VALUES (1,'Deshan','Deshan Anjana','$argon2id$v=19$m=19456,t=2,p=1$adsrkt5fN8oza8vRnr456g$8H6qnn84O7EATe/JpiatjBeqtrC6QkvM7DGR06m7ht4','admin');
/*!40000 ALTER TABLE `Users` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `_sqlx_migrations`
--

DROP TABLE IF EXISTS `_sqlx_migrations`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `_sqlx_migrations` (
  `version` bigint NOT NULL,
  `description` text NOT NULL,
  `installed_on` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `success` tinyint(1) NOT NULL,
  `checksum` blob NOT NULL,
  `execution_time` bigint NOT NULL,
  PRIMARY KEY (`version`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `_sqlx_migrations`
--

LOCK TABLES `_sqlx_migrations` WRITE;
/*!40000 ALTER TABLE `_sqlx_migrations` DISABLE KEYS */;
INSERT INTO `_sqlx_migrations` VALUES (1,'initial schema','2026-12-19 14:03:18',1,_binary 'k\ÿ⁄¢\Ÿ˝e¿\n\⁄\rY\ﬂz¨\Ê?Å}\Ã\÷\Ós\⁄\ﬁƒò<\«(zÅ\¬H!\r“Ü Jà°ƒì\Ú´†',45230458),(2,'add expense payment details','2026-12-19 14:03:18',0,_binary '\Ï¸≠C\“fàÇ<e\ÓgY\Ú\'a∫\‹\Á\“ﬁò…§ë\"¶¯ä\ˆ<\ÎvS\ÈÕÄˇ|û\˜\rì`ª',-1);
/*!40000 ALTER TABLE `_sqlx_migrations` ENABLE KEYS */;
UNLOCK TABLES;
/*!40103 SET TIME_ZONE=@OLD_TIME_ZONE */;

/*!40101 SET SQL_MODE=@OLD_SQL_MODE */;
/*!40014 SET FOREIGN_KEY_CHECKS=@OLD_FOREIGN_KEY_CHECKS */;
/*!40014 SET UNIQUE_CHECKS=@OLD_UNIQUE_CHECKS */;
/*!40101 SET CHARACTER_SET_CLIENT=@OLD_CHARACTER_SET_CLIENT */;
/*!40101 SET CHARACTER_SET_RESULTS=@OLD_CHARACTER_SET_RESULTS */;
/*!40101 SET COLLATION_CONNECTION=@OLD_COLLATION_CONNECTION */;
/*!40111 SET SQL_NOTES=@OLD_SQL_NOTES */;

-- Dump completed on 2026-12-21 12:11:15
