const axios = require('axios');
require('dotenv').config({ path: '.env.local' });
require('dotenv').config({ path: '.env' });

const CANVAS_BASE_URL = process.env.CANVAS_BASE_URL;
const CANVAS_API_TOKEN = process.env.CANVAS_API_TOKEN;
const CANVAS_COURSE_ID = process.env.CANVAS_COURSE_ID;

if (!CANVAS_BASE_URL || !CANVAS_API_TOKEN || !CANVAS_COURSE_ID) {
  console.error('❌ Missing Canvas configuration in .env');
  console.error('Required: CANVAS_BASE_URL, CANVAS_API_TOKEN, CANVAS_COURSE_ID');
  process.exit(1);
}

console.log('🔍 Verifying Canvas Access...');
console.log(`URL: ${CANVAS_BASE_URL}`);
console.log(`Course ID: ${CANVAS_COURSE_ID}`);

async function verifyAccess() {
  try {
    // 1. Check Course Access
    console.log('\n[1/2] Checking Course Access...');
    const courseResponse = await axios.get(`${CANVAS_BASE_URL}/api/v1/courses/${CANVAS_COURSE_ID}`, {
      headers: { Authorization: `Bearer ${CANVAS_API_TOKEN}` }
    });
    console.log(`✅ Success! Connected to course: "${courseResponse.data.name}"`);

    // 2. Check Student Data Access (Enrollments)
    console.log('\n[2/2] Checking Student Data Access...');
    const enrollmentsResponse = await axios.get(`${CANVAS_BASE_URL}/api/v1/courses/${CANVAS_COURSE_ID}/enrollments`, {
      headers: { Authorization: `Bearer ${CANVAS_API_TOKEN}` },
      params: { per_page: 5 }
    });
    
    const students = enrollmentsResponse.data;
    console.log(`✅ Success! Retrieved ${students.length} enrollments (showing first few):`);
    
    students.forEach(e => {
      console.log(`   - ${e.user.name} (${e.role})`);
    });

    console.log('\n✨ Verification Complete: You have access to student data.');

  } catch (error) {
    if (error.response) {
      console.error(`❌ API Error: ${error.response.status} ${error.response.statusText}`);
      console.error('Details:', error.response.data);
    } else {
      console.error('❌ Network/Unknown Error:', error.message);
    }
    process.exit(1);
  }
}

verifyAccess();
