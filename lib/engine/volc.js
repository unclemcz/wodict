// Volcengine translation depends on the third-party SDK; install it first.

// import VolcEngineSDK from "volcengine-sdk";
const VolcEngineSDK = require("volcengine-sdk");
const axios = require("axios");
//
const { ApiInfo, ServiceInfo, Credentials, API, Request } = VolcEngineSDK;


const apiurl = 'translate.volcengineapi.com';
const regionid = 'cn-north-1';


async function translate(text,engine) {
    // Set AK/SK credentials.
    const AK = engine.appid;
    const SK = engine.key;
    const name = engine.name;

    text = text.replace(/[\r\n]/g, '');
    text = Buffer.from(text, 'utf8').toString('utf8');

    let result = {};
    if (AK == '' || AK == null || AK == undefined) {
        result.origintext = '请配置火山翻译accessKeyId';
        result.resulttext = '请配置火山翻译accessKeyId';
        return result;
    } else if(SK == '' || SK == null || SK == undefined) {
        result.origintext = '请配置火山翻译Secret Access Key';
        result.resulttext = '请配置火山翻译Secret Access Key';
        return result;
    }

    // API credentials.
    const credentials = new Credentials(AK, SK, 'translate', regionid);
    // Set request header, query, and body.
    const header = new Request.Header({
        'Content-Type': 'application/json'
    });
    const query = new Request.Query({
        'Action': 'TranslateText',
        'Version': '2020-06-01'
    });
    const body = new Request.Body({
        'TargetLanguage': 'zh',
        'TextList': [text]
    });

    // Set service and API info.
    const serviceInfo = new ServiceInfo(
        apiurl,
        header,
        credentials
    );
    const apiInfo = new ApiInfo('POST', '/', query, body);


    // Build the API request.
    const api = API(serviceInfo, apiInfo);
    //console.log(api.url, api.params, api.config);

    // Fetch API data and send the request.
    let res = await axios.post(api.url, api.params, api.config);
    res = res.data;
    console.log(res);

    if(!res.ResponseMetadata.Error){
        result.origintext = text;
        result.resulttext = res.TranslationList[0].Translation + '['+name+']';
    }else{
        result.origintext = text;
        result.resulttext = JSON.stringify(res);
    }
    return result;
}






exports.translate = translate;