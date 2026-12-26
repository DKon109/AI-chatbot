// Enhanced error handling middleware
const errorHandler = (err, req, res, next) => {
  // Authentication errors may carry request credentials or database details in
  // their message/stack. Keep those values out of server logs.
  const isAuthRequest = /^\/api\/auth(?:[/?]|$)/i.test(req.originalUrl || req.url || '');
  if (isAuthRequest) {
    console.error('Authentication request failed', {
      method: req.method,
      timestamp: new Date().toISOString()
    });
  } else {
    console.error('Error occurred:', {
      message: err.message,
      stack: err.stack,
      url: req.url,
      method: req.method,
      timestamp: new Date().toISOString()
    });
  }

  // Default error
  let error = {
    message: err.message || 'Internal Server Error',
    status: err.status || 500
  };

  // Mongoose validation error
  if (err.name === 'ValidationError') {
    error.message = 'Validation Error';
    error.status = 400;
    error.details = Object.values(err.errors).map(val => val.message);
  }

  // JWT errors
  if (err.name === 'JsonWebTokenError') {
    error.message = 'Invalid token';
    error.status = 401;
  }

  if (err.name === 'TokenExpiredError') {
    error.message = 'Token expired';
    error.status = 401;
  }

  // PostgreSQL errors
  if (err.code === '23505') { // Unique violation
    error.message = 'Resource already exists';
    error.status = 409;
  }

  if (err.code === '23503') { // Foreign key violation
    error.message = 'Referenced resource not found';
    error.status = 400;
  }

  res.status(error.status).json({
    success: false,
    error: error.message,
    ...(process.env.NODE_ENV === 'development' && { 
      stack: err.stack,
      details: error.details 
    })
  });
};

module.exports = errorHandler;
