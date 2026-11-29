import dotenv from 'dotenv';
import { fileURLToPath } from 'url';
import { dirname, resolve } from 'path';

const __dirname = dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: resolve(__dirname, '../server/.env') });

import mongoose from 'mongoose';

await mongoose.connect(process.env.MONGODB_URI);
console.log('Connected to DB');

const Resource = mongoose.model('Resource', new mongoose.Schema({}, { strict: false }));

// Delete all sample paper type Resources that were seeded
const result = await Resource.deleteMany({ 
  resourceType: { $in: ['cbse_sample_papers', 'sample_paper'] } 
});
console.log(`Deleted ${result.deletedCount} sample paper Resource(s)`);

await mongoose.disconnect();
console.log('Done.');
