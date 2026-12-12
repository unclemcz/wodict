// Configuration.

const { app} = require('electron')

const fs = require('fs-extra')
const path = require('node:path')

let cfg_file = path.join(app.getPath("userData"), 'config.json');

let cfg ={
    "notification":false,
    "autotranslate":true,
    // Persistent collapse-to-top: auto-collapse when the pointer leaves the main window.
    "collapsetotop":false,
    "curengine":"baidu",
    "curocr":"baiduocr",
    "baiduocr":{
        "name":"百度OCR识别",
        "ak":"",
        "sk":""
    },
    "wxocr":{
        "name":"微信OCR识别",
        "url":""
    },
    "baidu":{
        "name":"百度通用文本翻译",
        "appid":"",
        "key":""
    },
    "youdao":{
        "name":"网易有道文本翻译",
        "appid":"",
        "key":""
    },
    "tencent":{
        "name":"腾讯机器文本翻译",
        "appid":"",
        "key":""
    },
    "alibase":{
        "name":"阿里机器文本翻译",
        "appid":"",
        "key":""
    },
    "volc":{
        "name":"火山机器文本翻译",
        "appid":"",
        "key":""
    },
    "huawei":{
        "name":"华为机器文本翻译",
        "appid":"",
        "key":""
    },
    "kimi":{
        "name":"Kimi大模型",
        "model":"",
        "key":""
    },
    "ollama":{
        "name":"ollama大模型工具",
        "url":"",
        "model":""
    },
    "ollamaocr":{
        "name":"ollama模型OCR识别",
        "url":"",
        "model":""}
}


function cfginit() {
    console.log("userData:",app.getPath("userData"));
    const exists = fs.pathExistsSync(cfg_file);
    console.log('Config exists at', cfg_file, ':', exists);
    if (!exists) {
        console.log('Writing default config.json');
        try {
            fs.writeJsonSync(cfg_file, cfg);
            console.log('Default config.json written');
        } catch (error) {
            console.error(error)
        }

    }
}


function cfgsave(cfg_t) {
    console.log('Saving config.json');
    try {
        fs.writeJsonSync(cfg_file, cfg_t);
        console.log('config.json saved');
    } catch (error) {
        console.error(error)
    }
}

function cfgread() {
    cfginit();
    try {
        console.log('Reading', cfg_file);
        const cfg_t = fs.readJsonSync(cfg_file)
        //console.log(JSON.stringify(cfg_t));
        return cfg_t;
    } catch (error) {
        console.error(error)
    }
}


exports.cfgsave = cfgsave;
exports.cfgread = cfgread;