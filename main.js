

const { app, Menu,clipboard,dialog, BrowserWindow,screen,desktopCapturer,Notification,Tray,ipcMain } = require('electron')
const clipboardWatcher = require('electron-clipboard-watcher')
const translate = require('./lib/engine/translate.js')
const ocr = require('./lib/engine/ocr.js')
const path = require('node:path')
const cfg = require('./lib/engine/config.js')
const { createEdgeDock } = require('./lib/window/edge-dock.js')


let tray = null
let cfgobj = {};

let configWindow;
let aboutWindow;
let mainWindow_clone;
let controller ;
let dockController;
let collapseFeatureAvailable = false;


function createWindow () {
  if (dockController) {
    dockController.dispose();
    dockController = null;
  }
  // When the app starts collapsed, never show the window at all. Hiding it right
  // after creation races with the initial map under XWayland and can leave the native
  // window visible while Electron believes it is hidden.
  const startCollapsed = cfgobj.collapsetotop === true;
  const mainWindow = new BrowserWindow({
    //frame: false,
    width: 350,
    height: 520,
    //useContentSize:true,
    hasShadow:false,
    icon: path.join(__dirname, 'lib/img/icon.png'),
    //x:0, //left top
    //x:screen.getPrimaryDisplay().workAreaSize.width-350, //right top
    //y:-100,
    //resizable:false,
    show: !startCollapsed,
    alwaysOnTop:true,
    skipTaskbar: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js')
    }
  });
  console.log('screen',screen.getPrimaryDisplay().workAreaSize.width);
  mainWindow_clone = mainWindow;
  mainWindow.setAlwaysOnTop(true);

  mainWindow.on('close', (event) => {
    event.preventDefault();
    if (cfgobj.collapsetotop === true && collapseFeatureAvailable && dockController) {
      dockController.collapseToTop();
      return;
    }
    mainWindow.hide();
    mainWindow.setSkipTaskbar(true);
  });

  mainWindow.loadFile('index.html')

  // Initialize non-critical config values when unset.
  if (!cfgobj.autotranslate) {
    cfgobj.autotranslate=true;
  }

  // Persistent collapse-to-top: once enabled in the tray menu, the window
  // auto-collapses when the pointer leaves and expands from the top bar.
  dockController = createEdgeDock({ mainWindow });
  const collapseResult = dockController.setEnabled(true);
  collapseFeatureAvailable = collapseResult.ok;
  if (!collapseFeatureAvailable) {
    console.error('Collapse-to-top unavailable:', collapseResult.reason);
    // The window was created hidden because the config asked to start collapsed.
    if (!mainWindow.isVisible()) mainWindow.show();
  } else {
    dockController.setAutoCollapse(startCollapsed);
    if (startCollapsed) {
      dockController.collapseToTop();
    }
  }

  // Set the tray icon from the current config.
  const iconpath = cfgobj.autotranslate ? path.join(__dirname, 'lib/img/icon.png') : path.join(__dirname, 'lib/img/icongrey.png');
  // Tray.
  tray = new Tray(iconpath);


  const contextMenu = Menu.buildFromTemplate([
    {click:(menuItem)=>{
      if (cfgobj.autotranslate || cfgobj.autotranslate==true) {
        cfgobj.autotranslate=false;
        tray.setImage(path.join(__dirname, 'lib/img/icongrey.png'));
      }else{
        cfgobj.autotranslate=true;
        tray.setImage(path.join(__dirname, 'lib/img/icon.png'));
      }
      menuItem.checked = cfgobj.autotranslate;
      //menuItem.checked = false;
      //cfgobj.autotranslate = !cfgobj.autotranslate;
      tray.setContextMenu(contextMenu);
      console.log('Auto-translate:', cfgobj.autotranslate, menuItem.checked);
    },  label: '自动翻译', type: 'checkbox',checked: cfgobj.autotranslate},
        {click:(menuItem)=>{
      cfgobj.notification = !cfgobj.notification;
      menuItem.checked = cfgobj.notification;
      tray.setContextMenu(contextMenu);
      console.log('Translation notifications:', cfgobj.notification);
    },  label: '翻译通知', type: 'checkbox',checked: cfgobj.notification},
    {click(){dockController.show(true);}, label: '显示窗口', type: 'normal' },
    {click:(menuItem)=>{
      const enable = !cfgobj.collapsetotop;
      cfgobj.collapsetotop = enable;
      menuItem.checked = enable;
      cfg.cfgsave(cfgobj);
      if (collapseFeatureAvailable && dockController) {
        dockController.setAutoCollapse(enable);
        if (enable) {
          dockController.collapseToTop();
        } else {
          dockController.show(true);
        }
      }
      tray.setContextMenu(contextMenu);
    }, label: '收起到顶部', type: 'checkbox', checked: cfgobj.collapsetotop === true, enabled: collapseFeatureAvailable},
    {click(){mainWindow.destroy();app.quit();}, label: '退出', type: 'normal' }
  ])
  tray.setContextMenu(contextMenu);
  tray.on('click', ()=> {
    if (!mainWindow.isVisible()) {
      dockController.show(true);
      return;
    }
    if (cfgobj.collapsetotop === true && collapseFeatureAvailable && dockController) {
      dockController.collapseToTop();
      return;
    }
    mainWindow.hide();
  });
  
  //mainWindow.webContents.openDevTools();

  // Send the engine list to the renderer.
  mainWindow.webContents.on('did-finish-load', () => {  
    mainWindow.webContents.send('enginelist', cfgobj);
  });  

  clipboardWatcher({
    watchDelay: 1000,
    onTextChange: async function (text) { 
      console.log(text);
      let result = {};
      if (cfgobj.autotranslate) {
        const engine_type = cfgobj.curengine;
        const engine = cfgobj[engine_type];
        controller = new AbortController();
        result = await translate.translate(text,engine_type,engine,mainWindow,controller);
      } else {                          
        result = {"origintext":text,"resulttext":"自动翻译功能未开启，开启后才能监测剪切板并翻译哦。"};
        mainWindow.webContents.send('update-text', result);
      }
      // Optional translation notification.
      if (cfgobj.notification==true && (result.resulttext!='model-api-stream') ) {
        new Notification({
          icon:'./lib/img/icon.png',
          silent:true,
          //title: result.origintext,
          body: result.resulttext
        }).show();
      }
    }
  })
}

function createSelectionWindow() {
  const displays = screen.getAllDisplays();
  const primaryDisplay = displays.find(d => d.bounds.x === 0 && d.bounds.y === 0);

  const { width, height } = primaryDisplay.size;

  const selectionWindow = new BrowserWindow({
    width,
    height,
    transparent: true,
    frame: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preloadjs', 'preload-selection.js'),
      contextIsolation: true,
      //sandbox: true,
    },
  });

  selectionWindow.loadFile('html/selection.html');
  //selectionWindow.webContents.openDevTools();

  return selectionWindow;
}

// Translation engine configuration window.
function createConfigWindow() {
  if (!configWindow || configWindow.isDestroyed()) {
    configWindow = new BrowserWindow({
      width: 800,
      height: 400,
      icon: path.join(__dirname, 'lib/img/icon.png'),
      //x:0, //left top
      //y:0,
      //resizable:false,
      //alwaysOnTop:true,
      webPreferences: {
        preload: path.join(__dirname, 'preloadjs/config.js')
      }
    })
    configWindow.loadFile('html/config.html');
    
    //configWindow.webContents.openDevTools();
    //
    configWindow.webContents.on('did-finish-load', () => {  
      configWindow.webContents.send('enginelist', cfgobj);
    });  
  }else{
    configWindow.focus();
    configWindow.show();
  }
}

// About window.
function createAboutWindow() {
  if (!aboutWindow || aboutWindow.isDestroyed()) {
    aboutWindow = new BrowserWindow({
      width: 400,
      height: 420,
      icon: path.join(__dirname, 'lib/img/icon.png'),
      //x:0, //left top
      //y:0,
      resizable:false,
      //alwaysOnTop:true,
      webPreferences: {
        preload: path.join(__dirname, 'preloadjs/about.js')
      }
    })
    aboutWindow.loadFile('html/about.html');
    
    //aboutWindow.webContents.openDevTools();
    //
    aboutWindow.webContents.on('did-finish-load', () => {  
      aboutWindow.webContents.send('app-version', app.getVersion());
    });
  }else{
    aboutWindow.focus();
    aboutWindow.show();
  }
}

app.whenReady().then(() => {
  const gotTheLock = app.requestSingleInstanceLock();
  if (!gotTheLock) {
    console.log("Another instance is already running.");
    //return false;
    app.quit();
  }else{
    console.log("ready to start");
    cfgobj = cfg.cfgread();

    Menu.setApplicationMenu(null); // menu null
    createWindow()

    // Watch engine changes and update the config.
    ipcMain.on('change-engine', async function (event, engine) {
      console.log("ipcMain.on change-engine",engine);
      cfgobj.curengine = engine;
      //cfg.cfgsave(cfgobj);
      const type = engine;
      const engine_t = cfgobj[engine];
      //console.log('engine_t',type,engine_t);
      const mlist = await translate.modellist(type,engine_t,mainWindow_clone);
      //console.log(mlist);
      if (mlist.length > 0) {
        cfgobj[engine].model = mlist[0];
      }
      //console.log(cfgobj);
      cfg.cfgsave(cfgobj);
    });

    // Watch OCR engine changes.
    ipcMain.on('change-ocr', async function (event, ocr) {
      console.log("ipcMain.on change-ocr",ocr);
      cfgobj.curocr = ocr;
      cfg.cfgsave(cfgobj);
    });

    // Watch model changes.
    ipcMain.on('change-model', async function (event, model) {
      console.log("ipcMain.on change-model",model);
      let curengine = cfgobj.curengine;
      cfgobj[curengine].model = model;
      cfg.cfgsave(cfgobj);
    });

 

  
    
  
    // Legacy translation IPC (disabled).
    ipcMain.handle('translator', async (event,query) => {
      const engine_type = cfgobj.curengine;
      const engine = cfgobj[engine_type];
      const result = await translate.translate(query,engine_type,engine);
      return result;
    });
    // Manual translation; kept for streaming LLM responses (translator -> translatorV2).
    ipcMain.on('translatorV2', async (event, query) => {
      //console.log("translatorV2");
      const engine_type = cfgobj.curengine;
      const engine = cfgobj[engine_type];
      controller = new AbortController();
      await translate.translate(query,engine_type,engine,mainWindow_clone,controller);
    });

    // Open the engine config window.
    ipcMain.handle('open-config', async (event) => {
      createConfigWindow();
    });
    // Open the about window.
    ipcMain.on('open-about', async (event) => {
      createAboutWindow();
    });

    // Stop translation.
    ipcMain.on('abort-translate', async (event) => {
      if (controller) controller.abort();
      console.log("abort-translate");
      let result = {"origintext":"","resulttext":"翻译已停止","done":true};
      mainWindow_clone.webContents.send('update-text', result);
    });

    // Save engine config from the config window.
    ipcMain.on('save-cfg', async (event,cfg_t) => {
      const curengine = cfgobj.curengine;
      for (const key in cfg_t) {
        cfgobj[key] = cfg_t[key];
        //console.log(cfg[key]);
        if (cfgobj[curengine].key=='' &&  cfgobj[key].key!= '') {
          cfgobj.curengine = key;
        }
      }
      cfg.cfgsave(cfgobj);
      mainWindow_clone.webContents.send('enginelist', cfgobj);
    });

    // Screenshot: handle screen source requests.
    ipcMain.handle('get-sources', async () => {
      const sources = await desktopCapturer.getSources({ types: ['screen'] });
      return sources.map((source) => ({
        id: source.id,
        name: source.name,
        thumbnail: source.thumbnail.toDataURL(),
      }));
    });

    // Register IPC to open the selection window.
    ipcMain.on('open-selection-window', async () => {
      // When persistent collapse-to-top is enabled, collapse first so the window
      // does not cover the desktop during screenshot selection.
      if (cfgobj.collapsetotop === true && collapseFeatureAvailable && dockController) {
        dockController.collapseToTop();
        await new Promise((resolve) => setTimeout(resolve, 200));
      }
      createSelectionWindow(); // Create the full-screen selection window.
    });


    ipcMain.on('selection-complete', async (event, { x, y, width, height }) => {
        const fs = require('fs');
        const path = require('path');
        console.log(`Screenshot region: (x:${x}, y:${y}, width:${width}, height:${height})`);
        if (width <= 0 || height <= 0) {
            console.warn('Invalid screenshot region');
            return;
        }

        const displays = screen.getAllDisplays();

        // Find the display containing the click.
        const display = displays.find(d =>
            x >= d.bounds.x &&
            y >= d.bounds.y &&
            x < d.bounds.x + d.bounds.width &&
            y < d.bounds.y + d.bounds.height
        );

        if (!display) {
            console.error('Could not find the display for the screenshot region');
            return;
        }

        console.log(`Selected display: ${display.id}`);
        console.log('Display bounds:', display.bounds);

        const sources = await desktopCapturer.getSources({ types: ['screen'],thumbnailSize:{ width: display.bounds.width, height: display.bounds.height } });

        // Try to match a desktop source.
        const selectedSource = sources[0];

        if (!selectedSource) {
            console.error('No matching display source found; check source.name or try another display');
            return;
        }

        // Full screenshot image data.
        const screenImage = selectedSource.thumbnail;

        // Crop the selected region.
        const croppedImage = screenImage.crop({
            x,
            y,
            width,
            height
        });

        // Store screenshots under ./tmp/.
        const tmpDir = path.join(__dirname, 'tmp');
        if (!fs.existsSync(tmpDir)) {
            fs.mkdirSync(tmpDir);
        }

        //const tmpPath64 = path.join(tmpDir, `screenshot-${Date.now()}.txt`);
        // Save croppedImage as base64.
        //console.log(tmpPath64);
        //fs.writeFileSync(tmpPath64, croppedImage.toDataURL());
        let curocr = cfgobj.curocr;
        console.log('curocr',curocr);
        try{
          ocrtext = await ocr.ocr(croppedImage.toDataURL(),curocr,cfgobj[curocr],mainWindow_clone);
          // Copy OCR text to the clipboard to trigger translation.
          clipboard.writeText(ocrtext);
        }catch(e){
          dialog.showErrorBox('OCR抛出错误', e.message);
        }
    });


    app.on('activate', function () {
      if (BrowserWindow.getAllWindows().length === 0) createWindow()
    })
  }

})

app.on('before-quit', function () {
  if (dockController) {
    dockController.dispose();
    dockController = null;
  }
});

app.on('window-all-closed', function () {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})


