// Quick test script to verify authentication setup
// Run with: node test-auth.js

const { createClient } = require('@supabase/supabase-js');

// Your Supabase configuration (from .env file)
const supabaseUrl = 'https://vwbgtbmkyvqzmrvrcdtq.supabase.co';
const supabaseAnonKey = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InZ3Ymd0Ym1reXZxem1ydnJjZHRxIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NTU3MDc1MTgsImV4cCI6MjA3MTI4MzUxOH0.VNR9d_n9AUQjxNBmLvyExs4zk0yX2LXDF5-GSx-_-1k';

async function testConnection() {
  console.log('🔍 Testing Supabase connection...\n');
  
  try {
    // Test HTTP connectivity
    console.log('1. Testing HTTP connectivity...');
    const httpResponse = await fetch(supabaseUrl);
    console.log(`   ✅ HTTP Status: ${httpResponse.status}`);
    
    // Test Supabase client initialization
    console.log('2. Testing Supabase client...');
    const supabase = createClient(supabaseUrl, supabaseAnonKey);
    console.log('   ✅ Client created successfully');
    
    // Test database query
    console.log('3. Testing database query...');
    const { data, error } = await supabase
      .from('users')
      .select('count')
      .limit(1);
    
    if (error) {
      console.log(`   ❌ Database error: ${error.message}`);
    } else {
      console.log('   ✅ Database query successful');
    }
    
    // Test auth service
    console.log('4. Testing auth service...');
    const { data: authData, error: authError } = await supabase.auth.getSession();
    if (authError) {
      console.log(`   ❌ Auth error: ${authError.message}`);
    } else {
      console.log('   ✅ Auth service accessible');
    }
    
    console.log('\n🎉 Connection test completed!');
    
  } catch (error) {
    console.log(`\n❌ Connection test failed: ${error.message}`);
    console.log('Stack trace:', error.stack);
  }
}

testConnection();
