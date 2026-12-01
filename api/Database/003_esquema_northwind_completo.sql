-- 003_esquema_northwind_completo.sql
-- Completa la base `nwind` con las tablas que espera ContextoDB/UsuariosDB.
-- Idempotente: se puede ejecutar varias veces sin duplicar datos.
-- No toca `categories`, `products` ni `suppliers` (ya existen y tienen datos).

-- ---------------------------------------------------------------------------
-- Clientes
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS customers (
    CustomerID   CHAR(5)      NOT NULL,
    CompanyName  VARCHAR(40)  NOT NULL,
    ContactName  VARCHAR(30)  NULL,
    ContactTitle VARCHAR(30)  NULL,
    Address      VARCHAR(60)  NULL,
    City         VARCHAR(15)  NULL,
    Region       VARCHAR(15)  NULL,
    PostalCode   VARCHAR(10)  NULL,
    Country      VARCHAR(15)  NULL,
    Phone        VARCHAR(24)  NULL,
    Fax          VARCHAR(24)  NULL,
    is_active    TINYINT(1)   NOT NULL DEFAULT 1,
    PRIMARY KEY (CustomerID),
    KEY City (City),
    KEY CompanyName (CompanyName),
    KEY PostalCode (PostalCode),
    KEY Region (Region)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ---------------------------------------------------------------------------
-- Empleados
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS employees (
    EmployeeID      INT          NOT NULL AUTO_INCREMENT,
    LastName        VARCHAR(20)  NOT NULL,
    FirstName       VARCHAR(10)  NOT NULL,
    Title           VARCHAR(30)  NULL,
    TitleOfCourtesy VARCHAR(25)  NULL,
    BirthDate       DATETIME     NULL,
    HireDate        DATETIME     NULL,
    Address         VARCHAR(60)  NULL,
    City            VARCHAR(15)  NULL,
    Region          VARCHAR(15)  NULL,
    PostalCode      VARCHAR(10)  NULL,
    Country         VARCHAR(15)  NULL,
    HomePhone       VARCHAR(24)  NULL,
    Extension       VARCHAR(4)   NULL,
    Photo           LONGBLOB     NULL,
    Notes           LONGTEXT     NULL,
    ReportsTo       INT          NULL,
    PhotoPath       VARCHAR(255) NULL,
    is_active       TINYINT(1)   NOT NULL DEFAULT 1,
    PRIMARY KEY (EmployeeID),
    KEY FK_Employees_Employees (ReportsTo),
    KEY LastName (LastName),
    KEY inde (FirstName),
    KEY PostalCode (PostalCode),
    CONSTRAINT FK_Employees_Employees FOREIGN KEY (ReportsTo) REFERENCES employees (EmployeeID)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ---------------------------------------------------------------------------
-- Transportistas
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS shippers (
    ShipperID   INT          NOT NULL AUTO_INCREMENT,
    CompanyName VARCHAR(40)  NOT NULL,
    Phone       VARCHAR(24)  NULL,
    PRIMARY KEY (ShipperID)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ---------------------------------------------------------------------------
-- Pedidos y detalle
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS orders (
    OrderID        INT           NOT NULL AUTO_INCREMENT,
    CustomerID     CHAR(5)       NULL,
    EmployeeID     INT           NULL,
    OrderDate      DATETIME      NULL,
    RequiredDate   DATETIME      NULL,
    ShippedDate    DATETIME      NULL,
    ShipVia        INT           NULL,
    Freight        DECIMAL(19,4) NULL DEFAULT 0.0000,
    ShipName       VARCHAR(40)   NULL,
    ShipAddress    VARCHAR(60)   NULL,
    ShipCity       VARCHAR(15)   NULL,
    ShipRegion     VARCHAR(15)   NULL,
    ShipPostalCode VARCHAR(10)   NULL,
    ShipCountry    VARCHAR(15)   NULL,
    PRIMARY KEY (OrderID),
    KEY CustomerID (CustomerID),
    KEY CustomersOrders (CustomerID),
    KEY EmployeeID (EmployeeID),
    KEY EmployeesOrders (EmployeeID),
    KEY OrderDate (OrderDate),
    KEY ShipPostalCode (ShipPostalCode),
    KEY ShippedDate (ShippedDate),
    KEY ShippersOrders (ShipVia),
    CONSTRAINT FK_Orders_Customers FOREIGN KEY (CustomerID) REFERENCES customers (CustomerID),
    CONSTRAINT FK_Orders_Employees FOREIGN KEY (EmployeeID) REFERENCES employees (EmployeeID),
    CONSTRAINT FK_Orders_Shippers  FOREIGN KEY (ShipVia)    REFERENCES shippers (ShipperID)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- El modelo usa el nombre literal "order details" (con espacio), tal como lo
-- generó el scaffold del EDMX. No renombrar: rompe ContextoDB.
CREATE TABLE IF NOT EXISTS `order details` (
    OrderID   INT           NOT NULL,
    ProductID INT           NOT NULL,
    UnitPrice DECIMAL(19,4) NOT NULL,
    Quantity  SMALLINT      NOT NULL DEFAULT 1,
    Discount  DOUBLE        NOT NULL DEFAULT 0,
    PRIMARY KEY (OrderID, ProductID),
    KEY OrderID (OrderID),
    KEY OrdersOrder_Details (OrderID),
    KEY ProductID (ProductID),
    KEY ProductsOrder_Details (ProductID),
    CONSTRAINT FK_Order_Details_Orders   FOREIGN KEY (OrderID)   REFERENCES orders (OrderID),
    CONSTRAINT FK_Order_Details_Products FOREIGN KEY (ProductID) REFERENCES products (ProductID)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ---------------------------------------------------------------------------
-- Regiones y territorios (relación con empleados)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS region (
    RegionID          INT         NOT NULL,
    RegionDescription CHAR(50)    NOT NULL,
    PRIMARY KEY (RegionID)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS territories (
    TerritoryID          VARCHAR(20) NOT NULL,
    TerritoryDescription CHAR(50)    NOT NULL,
    RegionID             INT         NOT NULL,
    PRIMARY KEY (TerritoryID),
    KEY FK_Territories_Region (RegionID),
    CONSTRAINT FK_Territories_Region FOREIGN KEY (RegionID) REFERENCES region (RegionID)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS employeeterritories (
    EmployeeID  INT         NOT NULL,
    TerritoryID VARCHAR(20) NOT NULL,
    PRIMARY KEY (EmployeeID, TerritoryID),
    KEY FK_EmployeeTerritories_Territories (TerritoryID),
    CONSTRAINT FK_EmployeeTerritories_Employees    FOREIGN KEY (EmployeeID)  REFERENCES employees (EmployeeID),
    CONSTRAINT FK_EmployeeTerritories_Territories  FOREIGN KEY (TerritoryID) REFERENCES territories (TerritoryID)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ---------------------------------------------------------------------------
-- Segmentos de cliente
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS customerdemographics (
    CustomerTypeID CHAR(10) NOT NULL,
    CustomerDesc   LONGTEXT NULL,
    PRIMARY KEY (CustomerTypeID)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS customercustomerdemo (
    CustomerID     CHAR(5)  NOT NULL,
    CustomerTypeID CHAR(10) NOT NULL,
    PRIMARY KEY (CustomerID, CustomerTypeID),
    KEY FK_CustomerCustomerDemo (CustomerTypeID),
    CONSTRAINT FK_CustomerCustomerDemo_Customers      FOREIGN KEY (CustomerID)     REFERENCES customers (CustomerID),
    CONSTRAINT FK_CustomerCustomerDemo                FOREIGN KEY (CustomerTypeID) REFERENCES customerdemographics (CustomerTypeID)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ---------------------------------------------------------------------------
-- Cuentas de la API (001 + columnas de 002 en un solo paso)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS api_users (
    Id                    INT          NOT NULL AUTO_INCREMENT,
    Username              VARCHAR(50)  NOT NULL,
    NormalizedUsername    VARCHAR(50)  CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    PasswordHash          VARCHAR(512) NOT NULL,
    Role                  VARCHAR(16)  NOT NULL,
    IsActive              TINYINT(1)   NOT NULL DEFAULT 1,
    SecurityStamp         VARCHAR(32)  NOT NULL,
    CreatedAtUtc          DATETIME(6)  NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    failed_login_attempts INT          NOT NULL DEFAULT 0,
    lockout_end           DATETIME     NULL,
    customer_id           CHAR(5)      NULL,
    employee_id           INT          NULL,
    PRIMARY KEY (Id),
    UNIQUE KEY UX_api_users_NormalizedUsername (NormalizedUsername),
    UNIQUE KEY UX_api_users_customer_id (customer_id),
    UNIQUE KEY UX_api_users_employee_id (employee_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ===========================================================================
-- Datos de ejemplo
-- ===========================================================================

INSERT IGNORE INTO customers
    (CustomerID, CompanyName, ContactName, ContactTitle, Address, City, Region, PostalCode, Country, Phone, Fax, is_active)
VALUES
    ('ALFKI', 'Alfreds Futterkiste', 'Maria Anders', 'Sales Representative', 'Obere Str. 57', 'Berlin', NULL, '12209', 'Germany', '030-0074321', '030-0076545', 1),
    ('ANATR', 'Ana Trujillo Emparedados y helados', 'Ana Trujillo', 'Owner', 'Avda. de la Constitución 2222', 'Mexico D.F.', NULL, '05021', 'Mexico', '(5) 555-4729', '(5) 555-3745', 1),
    ('BONAP', 'Bon app''', 'Laurence Lebihan', 'Owner', '12, rue des Bouchers', 'Marseille', NULL, '13008', 'France', '91.24.45.40', '91.24.45.41', 1),
    ('CACTU', 'Cactus Comidas para llevar', 'Patricio Simpson', 'Sales Agent', 'Cerrito 333', 'Buenos Aires', NULL, '1010', 'Argentina', '(1) 135-5555', '(1) 135-4892', 1),
    ('DRACO', 'Draco S.A.', 'Sergio Ruiz', 'Owner', 'Av. del Libertador 1300', 'Buenos Aires', NULL, '1107', 'Argentina', '(1) 234-5678', NULL, 1),
    ('FOLKO', 'Folk och fa HB', 'Maria Larsson', 'Owner', 'Akergrand 24', 'Bracke', NULL, 'S-844 67', 'Sweden', '0695-346', NULL, 1);

INSERT IGNORE INTO employees
    (EmployeeID, LastName, FirstName, Title, TitleOfCourtesy, BirthDate, HireDate, Address, City, Region, PostalCode, Country, HomePhone, Extension, Notes, ReportsTo, PhotoPath, is_active)
VALUES
    -- ReportsTo va en NULL a propósito: con INSERT IGNORE, una FK autorreferente
    -- a una fila que todavía no existe haría que MySQL descarte la fila en silencio.
    (1, 'Davolio', 'Nancy', 'Sales Representative', 'Ms.', '1968-12-08 00:00:00', '1992-05-01 00:00:00', '507 - 20th Ave. E.', 'Seattle', 'WA', '98122', 'USA', '(206) 555-9857', '5467', 'Includes sales responsibilities.', NULL, 'http://localhost:5055/img/nancy.jpg', 1),
    (2, 'Fuller', 'Andrew', 'Vice President, Sales', 'Dr.', '1952-02-19 00:00:00', '1992-08-14 00:00:00', '908 W. Capitol Way', 'Tacoma', 'WA', '98401', 'USA', '(206) 555-9482', '3457', 'Sales manager for the whole team.', NULL, 'http://localhost:5055/img/andrew.jpg', 1),
    (3, 'Leverling', 'Janet', 'Sales Representative', 'Ms.', '1963-08-30 00:00:00', '1992-04-01 00:00:00', '722 Moss Bay Blvd.', 'Kirkland', 'WA', '98033', 'USA', '(206) 555-3412', '3355', 'Covers the western territory.', NULL, 'http://localhost:5055/img/janet.jpg', 1);

-- Jerarquía: Nancy y Janet reportan a Andrew (ya existen todas las filas).
UPDATE employees SET ReportsTo = 2 WHERE EmployeeID IN (1, 3);

INSERT IGNORE INTO shippers (ShipperID, CompanyName, Phone) VALUES
    (1, 'Speedy Express', '(503) 555-9831'),
    (2, 'United Package', '(503) 555-3199'),
    (3, 'Federal Shipping', '(503) 555-9931');

INSERT IGNORE INTO region (RegionID, RegionDescription) VALUES
    (1, 'Eastern'),
    (2, 'Western');

INSERT IGNORE INTO territories (TerritoryID, TerritoryDescription, RegionID) VALUES
    ('01581', 'Westboro', 1),
    ('02120', 'Boston', 1),
    ('98004', 'Bellevue', 2);

INSERT IGNORE INTO employeeterritories (EmployeeID, TerritoryID) VALUES
    (1, '01581'),
    (1, '02120'),
    (3, '98004');

INSERT IGNORE INTO customerdemographics (CustomerTypeID, CustomerDesc) VALUES
    ('Retail', 'Clientes de mostrador'),
    ('Wholesale', 'Clientes mayoristas');

INSERT IGNORE INTO customercustomerdemo (CustomerID, CustomerTypeID) VALUES
    ('ALFKI', 'Retail'),
    ('BONAP', 'Wholesale');

INSERT IGNORE INTO orders
    (OrderID, CustomerID, EmployeeID, OrderDate, RequiredDate, ShippedDate, ShipVia, Freight,
     ShipName, ShipAddress, ShipCity, ShipRegion, ShipPostalCode, ShipCountry)
VALUES
    (1, 'ALFKI', 1, '2026-10-05 10:15:00', '2026-11-02 00:00:00', '2026-10-08 09:00:00', 1, 32.3800,
     'Alfreds Futterkiste', 'Obere Str. 57', 'Berlin', NULL, '12209', 'Germany'),
    (2, 'ANATR', 1, '2026-10-06 12:40:00', '2026-11-03 00:00:00', '2026-10-10 15:20:00', 2, 11.6100,
     'Ana Trujillo Emparedados y helados', 'Avda. de la Constitución 2222', 'Mexico D.F.', NULL, '05021', 'Mexico'),
    (3, 'BONAP', 3, '2026-10-15 09:05:00', '2026-11-12 00:00:00', '2026-10-18 11:45:00', 3, 65.8300,
     'Bon app''', '12, rue des Bouchers', 'Marseille', NULL, '13008', 'France'),
    (4, 'CACTU', 3, '2026-10-22 16:30:00', '2026-11-19 00:00:00', '2026-10-25 08:10:00', 1, 8.5300,
     'Cactus Comidas para llevar', 'Cerrito 333', 'Buenos Aires', NULL, '1010', 'Argentina'),
    (5, 'FOLKO', 1, '2026-11-03 14:00:00', '2026-12-01 00:00:00', '2026-11-06 10:30:00', 2, 41.3400,
     'Folk och fa HB', 'Akergrand 24', 'Bracke', NULL, 'S-844 67', 'Sweden'),
    (6, 'DRACO', 3, '2026-11-12 11:20:00', '2026-12-10 00:00:00', NULL, 3, 19.9900,
     'Draco S.A.', 'Av. del Libertador 1300', 'Buenos Aires', NULL, '1107', 'Argentina');

INSERT IGNORE INTO `order details` (OrderID, ProductID, UnitPrice, Quantity, Discount) VALUES
    (1, 1, 18.0000, 12, 0),
    (1, 4, 22.0000, 6, 0.05),
    (2, 2, 19.0000, 10, 0),
    (2, 11, 21.0000, 4, 0),
    (3, 8, 40.0000, 3, 0.10),
    (3, 20, 81.0000, 1, 0),
    (4, 13, 6.0000, 25, 0),
    (4, 14, 23.2500, 8, 0),
    (5, 6, 25.0000, 5, 0),
    (5, 27, 43.9000, 12, 0.05),
    (6, 9, 97.0000, 2, 0),
    (6, 18, 62.5000, 4, 0);
