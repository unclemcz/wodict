


const btntranslator = document.getElementById('btntranslator') // Translate button
const origintext = document.getElementById('origintext')// Source text
const resulttext = document.getElementById('resulttext') // Translation result
const audiosource = document.getElementById('audiosource') // Audio source
const btnaudio = document.getElementById('btnaudio')  // Audio button
const btncut = document.getElementById('btncut');// OCR button
const modelselect = document.getElementById('modelselect') // Model

// Translate clipboard text.
window.electronAPI.onUpdateText((value) => {
  console.log("renderer.js onUpdateText:",value,value.done);
  if (value.origintext && value.origintext.toString() != ''){
    origintext.value = value.origintext.toString();    
  }
  resulttext.value = value.resulttext.toString();
  // Auto-scroll.
  resulttext.scrollTop = resulttext.scrollHeight;
  if (value.voice && value.voice.toString() != '') {
    audiosource.setAttribute('src', value.voice.toString());
    //btnaudio.style.display = '';
    btnaudio.disabled = false;
  }else{
    btnaudio.disabled = true;
  }
  if (value.done == undefined) value.done = true; 
  if (value.done == false){
    btntranslator.disabled = true;
  }else {
    btntranslator.disabled = false;
  }
});

// Update the source text field.
window.electronAPI.onUpdateOriginText((value) => {
  console.log("renderer.js onUpdateOriginText:",value,value.done);
  if (value.origintext && value.origintext.toString() != ''){
    origintext.value = value.origintext.toString();
  }
  origintext.scrollTop = origintext.scrollHeight;
});

// Handle clipboard write requests.
window.electronAPI.onWriteToClipboard((text) => {
  console.log('renderer.js onWriteToClipboard:', text);
  navigator.clipboard.writeText(text).then(() => {
    console.log('Clipboard write succeeded:', text);
  }).catch(err => {
    console.error('Clipboard write failed:', err);
  });
});


// Populate translation engine and OCR lists.
const engineselect = document.getElementById('engineselect')
const ocrselect = document.getElementById('ocrselect')
window.electronAPI.onEngineList((value) => {
  console.log("window.electronAPI.onEngineList",value);
  engineselect.options.length = 0;
  ocrselect.options.length = 0;
  let selected = 0; // Whether any option was selected.
  const curengine = value.curengine;
  const curocr = value.curocr;
  for (const key in value) {
    if (value[key].name && (!value[key].name.includes('OCR'))) {
      let newOption = document.createElement('option');  
      newOption.text = value[key].name; // Set label.
      newOption.value = key; // Set value.
      if (value[key].key!='') {
        if (key == curengine) {
          newOption.selected = true;
          selected = 1;
        }
        engineselect.add(newOption)
      }else{
        newOption.disabled = true;
        engineselect.add(newOption)
      }
    }else if(value[key].name && value[key].name.includes('OCR')){
      let newOption = document.createElement('option');  
      newOption.text = value[key].name; // Set label.
      newOption.value = key; // Set value.
      if(key == curocr){
        newOption.selected = true;
      }
      ocrselect.add(newOption);
    }
  }
  if (selected == 0) {  // Fall back to ollama when nothing is selected.
    window.electronAPI.changeEngine('ollama');
  }else{
    window.electronAPI.changeEngine(curengine);
  }

  // Enable the OCR button only when an OCR engine is configured.
  if (value.curocr&&value[value.curocr].ak!='') {
    btncut.disabled = false;
  }else{
    btncut.disabled = true;
  }
})


// Populate the model list.
window.electronAPI.onModelList((value) => {
  modelselect.options.length = 0;
  if (value.length > 0) {
    modelselect.hidden = false;
    for (const key in value) {
        let newOption = document.createElement('option');  
        newOption.text = value[key]; // Set label.
        newOption.value = value[key]; // Set value.
        if (key == 0) {
          newOption.selected = true;
        }
        modelselect.add(newOption)
        //console.log(key);
    }
  } else {
    modelselect.hidden = true;
  }

})

// Switch translation engine.
engineselect.addEventListener('change', function(event) {  
  let engine = event.target.value; // Selected option value.
  //let selectedOptionText = event.target.options[event.target.selectedIndex].text; // Selected option label.
  console.log('Selected option value:', engine);  
  //console.log('Selected option text:', selectedOptionText);  
  window.electronAPI.changeEngine(engine);
});  

// Switch model.
modelselect.addEventListener('change', function(event) {  
  let model = event.target.value; // Selected option value.
  //let selectedOptionText = event.target.options[event.target.selectedIndex].text; // Selected option label.
  console.log('Selected model value:', model);  
  //console.log('Selected option text:', selectedOptionText);  
  window.electronAPI.changeModel(model);
});  

// Switch OCR engine.
ocrselect.addEventListener('change', function(event) {  
  let ocr = event.target.value; // Selected option value.
  //let selectedOptionText = event.target.options[event.target.selectedIndex].text; // Selected option label.
  console.log('Selected ocr value:', ocr);  
  //console.log('Selected option text:', selectedOptionText);  
  window.electronAPI.changeOCR(ocr);
})

// Translate button click.
btntranslator.addEventListener('click', async () => {
  if (origintext.value == '') {
    resulttext.value = '源语言为空。';
  } else {
    await window.electronAPI.onTranslatorV2(origintext.value);
  }
})

// Open the engine config window.
const btnconfig = document.getElementById('btnconfig')
btnconfig.addEventListener('click', async () => {
   await window.electronAPI.onConfig();
})

// Open the about window.
const btnabout = document.getElementById('btnabout')
btnabout.addEventListener('click', async () => {
   await window.electronAPI.onAbout();
})

// Stop translation.
const btnabort = document.getElementById('btnabort')
btnabort.addEventListener('click', async () => {
   await window.electronAPI.onAbort();
   console.log('btnabort click');
})


// Play word audio.
//const btnaudio = document.getElementById('btnaudio');
const audioplayer = document.getElementById('audioplayer');
btnaudio.addEventListener('click', async () => {
  const audiosource = document.getElementById('audiosource');
  if (audiosource.getAttribute('src') != ''){
    await audioplayer.load();
    audioplayer.play();
  }
})



document.getElementById('btncut').addEventListener('click', async () => {
  try {
    window.electronAPI.send('open-selection-window'); // Open the selection window.
  } catch (error) {
    console.error('Error during screen capture:', error);
  }
});