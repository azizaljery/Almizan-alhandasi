import {parseDoc} from './draw/doc.mjs';
import {compareArchitecturalExperience} from './design-experience.mjs';
const node=(tag,text,cls)=>{const e=document.createElement(tag);if(text!=null)e.textContent=text;if(cls)e.className=cls;return e;};
export function architecturalExperienceCard(session,onSelect) {
 const card=node('section',null,'card architecture-experience');card.id='architectureExperience';
 card.setAttribute('aria-label','التجربة المعمارية');
 card.append(node('h2','التجربة المعمارية'),node('p','قارن رحابة الصالات وخدمة الضيافة والتأثيث في بدائلك، بقياسات من المخطط نفسه.','sub'));
 const button=node('button','قارن بدائلي','btn');button.type='button';button.setAttribute('aria-expanded','false');
 const host=node('div',null,'architecture-experience-results');host.id='architectureExperienceResults';host.hidden=true;
 button.setAttribute('aria-controls',host.id);
 button.addEventListener('click',()=>{
  if(host.childElementCount){host.hidden=!host.hidden;button.setAttribute('aria-expanded',String(!host.hidden));return;}
  try{
   const comparison=compareArchitecturalExperience(session.designs.map(d=>parseDoc(d.doc)),session.current);
   const wrap=node('div',null,'architecture-experience-scroll');wrap.tabIndex=0;wrap.setAttribute('role','region');wrap.setAttribute('aria-label','مقارنة القياسات المعمارية');
   const table=node('table');const caption=node('caption','رحابة وحركة وتفاصيل، مقاسة من كل مخطط.');table.append(caption);
   const header=node('tr');header.append(node('th','القياس'));
   comparison.profiles.forEach((profile,i)=>{const th=node('th');th.scope='col';const select=node('button',`التصميم ${i+1}`,'btn ghost');select.type='button';select.disabled=i===session.current;select.addEventListener('click',()=>onSelect(i));th.append(select);if(comparison.pareto.includes(i))th.append(node('small','مفاضلة متوازنة ضمن القياسات المتاحة','architecture-pareto'));header.append(th);});
   const thead=node('thead');thead.append(header);table.append(thead);const tbody=node('tbody');
   comparison.profiles[0]?.axes.forEach((axis,k)=>{const row=node('tr');const th=node('th',axis.label);th.scope='row';row.append(th);
    comparison.profiles.forEach(profile=>{const a=profile.axes[k];row.append(node('td',a.value===null?'غير متحقق':`${Number(a.value.toFixed(2)).toLocaleString('ar-SA-u-nu-latn')} ${a.unit}`));});tbody.append(row);});
   table.append(tbody);wrap.append(table);host.append(node('p',`محاور المقارنة المقاسة: ${comparison.profiles.map((p,i)=>`التصميم ${i+1}: ${p.axes.filter(a=>a.direction&&a.objective!==null).length} من ${p.axes.filter(a=>a.direction).length}`).join('، ')}`,'sub'),wrap,node('p','توضح البدائل المميزة مفاضلات الرحابة والحركة والتأثيث؛ اختَر ما يلائم أسلوب حياتك. مساحة الزجاج وحدها لا تقيس جودة الإضاءة أو الراحة الحرارية.','sub'));
   host.hidden=false;button.setAttribute('aria-expanded','true');
  }catch(error){host.replaceChildren(node('p','تعذرت المقارنة الهندسية؛ بقيت بدائلك محفوظة.','sub'));host.hidden=false;button.setAttribute('aria-expanded','true');}
 });
 card.append(button,host);return card;
}
