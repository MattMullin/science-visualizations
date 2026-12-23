// Optional single-machine Ollama adapter. No request until an installed model is explicitly selected.
// The model can choose a metric only. Dates, locations, calculations and source URLs stay local.
export async function interpret(question, model, tools, selection) {
  const endpoint='http://127.0.0.1:11434/api/'
  const options=['yield','acreage','condition','price','stocks','drought','heat','rain','wetness','unknown']
  if(!model || /cloud|:.*remote/i.test(model)) throw Error('Choose an installed local model.')
  const {models}=await (await fetch(endpoint+'tags')).json()
  if(!models.some(m=>m.name===model && !m.remote_host && m.size>0))throw Error('Model is not installed locally.')
  const res=await fetch(endpoint+'generate',{
    method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({model,stream:false,options:{temperature:0},format:{
      type:'object',properties:{metric:{type:'string',enum:options}},required:['metric']
    },prompt:'Classify one historical US corn question. Return unknown for unrelated, future or ambiguous requests. No numbers, explanations or commands. Question: '+JSON.stringify(question)})
  })
  if(!res.ok)throw Error('Local classification failed.')
  const {metric}=JSON.parse((await res.json()).response)
  return options.includes(metric)&&metric!=='unknown'?tools.answer(metric+' '+question,selection):tools.answer(question,selection)
}
