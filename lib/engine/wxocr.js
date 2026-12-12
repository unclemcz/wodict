const axios = require('axios');

const apiurl = 'http://localhost:5000/ocr'
async function ocr(imgbase64,engine) {
    /* curl example
    curl -X POST http://localhost:5000/ocr \
        -H "Content-Type: application/json" \
        -d '{"image": "BASE64_ENCODED_IMAGE_DATA"}'
    */
    console.log('Running wxocr');
    let wxurl = engine?.url  || apiurl;
    let wxkey = engine?.key;
    // Strip the "data:image/png;base64," prefix from imgbase64.
    imgbase64 = imgbase64.replace("data:image/png;base64,", "");
    try {
        const response = await axios.post(wxurl, {
            key: wxkey,
            image: imgbase64
        }, {
            headers: {
                'Content-Type': 'application/json'
            }
        });
        //console.log('OCR response:', JSON.stringify(response.data.result.ocr_response));
        let result  = response.data.ocr_response;
        if (!result) {
            throw new Error( JSON.stringify(response.data));
        }
        const resulttext = result
            .map(item => item.text || '')  // Ensure text exists.
            .join(' ');
        return resulttext;          


    } catch (error) {
        console.error('OCR request failed:', error);
        throw new Error(error);
    }
}

exports.ocr = ocr;
