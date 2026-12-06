ALTER TABLE ServiceJob
    MODIFY status ENUM('Pending', 'In Progress', 'Completed', 'Cancelled') DEFAULT 'Pending';
