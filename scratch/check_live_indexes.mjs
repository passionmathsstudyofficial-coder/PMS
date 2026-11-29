import dotenv from 'dotenv';
dotenv.config({ path: 'server/.env' });

// We can check via direct mongodb connection using mongoose or mongodb driver with server/.env
import mongoose from 'mongoose';

const mongoUri = process.env.MONGODB_URI;
console.log('Connecting to URI...');
await mongoose.connect(mongoUri);
console.log('Connected to DB:', mongoose.connection.name);

const chIndexes = await mongoose.connection.db.collection('chapters').indexes();
console.log('\n--- Chapters Collection Indexes ---');
chIndexes.forEach(idx => console.log(idx.name, JSON.stringify(idx.key), JSON.stringify(idx.partialFilterExpression || {})));

const bpIndexes = await mongoose.connection.db.collection('bookparts').indexes();
console.log('\n--- BookParts Collection Indexes ---');
bpIndexes.forEach(idx => console.log(idx.name, JSON.stringify(idx.key), JSON.stringify(idx.partialFilterExpression || {})));

await mongoose.disconnect();
