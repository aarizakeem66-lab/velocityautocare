const express = require('express');
const mysql = require('mysql2');

const app = express();
app.use(express.json()); // Allows the server to parse JSON payloads

// 1. Configure the MySQL Database Connection Pool
const pool = mysql.createPool({
    host: 'localhost',
    user: 'root',          // Replace with your MySQL username
    password: 'password',  // Replace with your MySQL password
    database: 'velocity_auto_care',
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0
}).promise(); // Using the promise-based wrapper for cleaner async/await syntax

// 2. GET Endpoint: Fetch all available services
app.get('/api/services', async (req, res) => {
    try {
        const [rows] = await pool.query('SELECT * FROM services');
        res.status(200).json(rows);
    } catch (error) {
        console.error('Error fetching services:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// 3. POST Endpoint: Create a new booking
app.post('/api/bookings', async (req, res) => {
    const { customer_id, vehicle_id, appointment_date, appointment_time, notes, service_ids } = req.body;

    // Basic validation
    if (!customer_id || !vehicle_id || !appointment_date || !appointment_time || !service_ids || !service_ids.length) {
        return res.status(400).json({ error: 'Missing required booking fields.' });
    }

    // Get a connection from the pool to handle SQL transactions
    const connection = await pool.getConnection();

    try {
        // Start transaction: Ensure both the booking and services insert together, or not at all
        await connection.beginTransaction();

        // Insert into the bookings table
        const bookingQuery = `
            INSERT INTO bookings (customer_id, vehicle_id, appointment_date, appointment_time, status, notes) 
            VALUES (?, ?, ?, ?, 'Pending', ?)
        `;
        const [bookingResult] = await connection.query(bookingQuery, [customer_id, vehicle_id, appointment_date, appointment_time, notes]);
        
        const newBookingId = bookingResult.insertId;

        // Insert relationships into the booking_services bridge table
        const serviceLinkQuery = 'INSERT INTO booking_services (booking_id, service_id) VALUES (?, ?)';
        
        // Map through all service IDs and execute inserts
        for (const serviceId of service_ids) {
            await connection.query(serviceLinkQuery, [newBookingId, serviceId]);
        }

        // Commit transaction if all queries succeed
        await connection.commit();

        res.status(201).json({ 
            message: 'Booking successfully created!', 
            booking_id: newBookingId 
        });

    } catch (error) {
        // Rollback database changes if anything fails during the process
        await connection.rollback();
        console.error('Transaction failed. Rolling back.', error);
        res.status(500).json({ error: 'Failed to create booking.' });
    } finally {
        // Always release the connection back to the pool
        connection.release();
    }
});

// Start the server
const PORT = 3000;
app.listen(PORT, () => {
    console.log(`Velocity Auto Care API running on http://localhost:${PORT}`);
});