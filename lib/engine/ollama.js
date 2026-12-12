const axios = require("axios");
const parse  = require('json-stream');
const utils = require('../utils.js');

const apiurl = 'http://127.0.0.1:11434/';



async function translate(query,engine,win,controller) {
    //console.log(engine);
    let appid = engine.url;
    const key = engine.model;
    const name = engine.name;
    let result = {};
    if (key == '' || key == null || key == undefined) {
        result.origintext = 'ollama的模型未配置';
        result.resulttext = '请安装ollama与模型，并启动ollama服务。';
        win.webContents.send('update-text', result);
        return;
    }
    let origin = query; // Keep the original string for error display.
    query = query.replace(/[\r\n]/g, '');
    query = Buffer.from(query, 'utf8').toString('utf8');
    //query = "Translate the following text to Chinese: " + query;

    if (!utils.isUrl(appid)) {
        appid = apiurl
    }

    //console.log(appid,key);
    // LLM responses are slow; show a waiting message first.
    win.webContents.send('update-text', {"origintext":origin,"resulttext":"等待大模型["+key+"]翻译中......","done":false});
    const reqdata = {
        "model": key,
        "system": "You are a professional, authentic machine translation engine.",
        "prompt": "Translate the following text to chinese:"+query+".Output translation directly without any additional text.",
        //"stream": false
        "think":false
    }
    
    result.origintext = origin;
    result.resulttext = '';

    // const res = await axios.post(apiurl+'api/generate', reqdata, {responseType: 'stream'})
    // return res.data;
    
    axios.post(appid+'api/generate', reqdata, {responseType: 'stream',signal: controller.signal})
        .then(response => {
            // Parse streaming JSON with json-stream.
            const parser = parse();
            let i = 0;
            response.data.on('data', chunk => {
                // Feed data chunks to the parser.
                parser.write(chunk.toString());
            });
            response.data.on('end', () => {
                // Parsing complete.
                parser.end();
                console.log('Stream ended');
            });
            parser.on('data', data => {
                // Handle each parsed JSON object.
                if (!data.done) {
                    result.resulttext += data.response;  
                    result.done = false;
                } else {
                    result.resulttext += "["+name + ",模型:" + data.model+"]"; 
                    result.resulttext = result.resulttext.replace(/<think>[\s\S]*<\/think>/i, '');
                    result.done = true;
                }
                win.webContents.send('update-text', result);
                //console.log(result);
            });
            parser.on('error', error => {
                console.error('Error parsing JSON', error);
            });
        })
        .catch(error => {
            //console.error('Error during request:', JSON.stringify(error));
            result = {"origintext":origin,"resulttext":error.address+':'+error.port+' '+ error.syscall + ' ' + error.code,"done":true};
            win.webContents.send('update-text', result);
            console.log(result);
        });
}



async function modellist(engine) {
    let appid = engine.url;
    let curmodel = engine.model;
    let result = [];

    if (!utils.isUrl(appid)) {
        appid = apiurl
    }
    try {
        let mlist = await axios.get(appid+'api/tags');
        mlist = mlist.data.models;
        console.log('mlist',mlist);
        mlist.forEach(m => {
            if (m.model == curmodel) {
                result.unshift(m.model);
            } else {
                result.push(m.model);
            }
        });
    } catch (error) {
        console.error(error);
        //result = error;
    }
    return result;
}


exports.translate = translate;
exports.modellist = modellist;