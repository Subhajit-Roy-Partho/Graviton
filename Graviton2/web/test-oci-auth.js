const https = require('https');
const fs = require('fs');
const path = require('path');

// Load env
const envPath = path.resolve(__dirname, '.env.local');
const envConfig = require('dotenv').config({ path: envPath });

const clientId = process.env.OCI_CLIENT_ID;
const clientSecret = process.env.OCI_CLIENT_SECRET;
const issuer = process.env.OCI_ISSUER;

console.log('--- OCI Auth Test ---');
console.log(`Issuer: ${issuer}`);
console.log(`Client ID: ${clientId ? clientId.substring(0, 5) + '...' : 'MISSING'}`);
console.log(`Client Secret: ${clientSecret ? clientSecret.substring(0, 5) + '...' : 'MISSING'}`);

if (!clientId || !clientSecret || !issuer) {
    console.error('ERROR: Missing credentials in .env.local');
    process.exit(1);
}

// 1. Discovery
const discoveryUrl = `${issuer}/.well-known/openid-configuration`;
console.log(`\nFetching discovery: ${discoveryUrl}`);

https.get(discoveryUrl, (res) => {
    let data = '';
    res.on('data', chunk => data += chunk);
    res.on('end', () => {
        if (res.statusCode !== 200) {
            console.error(`Discovery Failed: ${res.statusCode} ${data}`);
            return;
        }
        
        const config = JSON.parse(data);
        const tokenEndpoint = config.token_endpoint;
        console.log(`Token Endpoint: ${tokenEndpoint}`);

        // 2. Test Client Credentials Grant (Requires 'Client Credentials' grant enabled in OCI)
        console.log('\nAttempting request...');
        
        // METHOD A: Client Secret Basic (Header)
        const authHeader = 'Basic ' + Buffer.from(`${clientId}:${clientSecret}`).toString('base64');
        const postData = new URLSearchParams({
            grant_type: 'client_credentials',
            scope: 'urn:opc:idm:__myscopes__' // Default internal scope
        }).toString();

        const options = {
            method: 'POST',
            headers: {
                'Authorization': authHeader,
                'Content-Type': 'application/x-www-form-urlencoded',
                'Content-Length': postData.length
            }
        };

        const req = https.request(tokenEndpoint, options, (tokenRes) => {
            let tokenData = '';
            tokenRes.on('data', chunk => tokenData += chunk);
            tokenRes.on('end', () => {
                console.log(`\nResponse Status: ${tokenRes.statusCode}`);
                console.log(`Response Body: ${tokenData}`);
                
                if (tokenRes.statusCode === 200) {
                    console.log('\nSUCCESS: Credentials are valid!');
                } else {
                    console.log('\nFAILURE: detailed error above.');
                }
            });
        });

        req.on('error', (e) => console.error(e));
        req.write(postData);
        req.end();
    });
}).on('error', (e) => console.error(e));
