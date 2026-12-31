// Module 8 style: Connecting to MongoDB using Mongoose and process.env.MONGODB_URL
// Never logs connection URI or credentials.

const mongoose = require("mongoose");
const { validateEnv } = require("./env");

const connectDatabase = async () => {
  if (mongoose.connection.readyState === 1) {
    return mongoose.connection;
  }

  const config = validateEnv();
  await mongoose.connect(config.mongoUrl, {
    autoIndex: true,
    serverSelectionTimeoutMS: 5000,
  });

  console.log("DB Connected Successfully");
  return mongoose.connection;
};

const closeDatabase = async () => {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
};

module.exports = {
  connectDatabase,
  closeDatabase,
};
