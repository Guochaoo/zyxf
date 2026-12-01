const assert=require('node:assert/strict');
module.exports=({scenario,reducedMotion,checks})=>{
  if(scenario==='mobile'&&reducedMotion==='reduce'){
    assert.ok(checks.transition.split(',').every(s=>parseFloat(s)===0),'reduced motion must disable menu transitions');
  }
};
