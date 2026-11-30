// Context actions delegate to the same inspector and document commands as the toolbar.
export function installStudioContext(editor,{properties,rename,rooms}){
  let menu;
  const close=()=>{if(menu){menu.remove();menu=null;}};
  function show({hit,room,clientX,clientY}){
    close();
    editor.select(hit?[hit.id]:room?.label?[room.label.id]:[]);
    menu=document.createElement('div');menu.className='studio-context';
    menu.setAttribute('role','dialog');menu.setAttribute('aria-label','تعديل المخطط');
    const title=document.createElement('strong');title.className='studio-context-title';
    title.textContent=hit?.kind==='walls'?'تعديل الجدار':hit?.kind==='openings'?'تعديل الفتحة':hit?.kind==='fixtures'?'تعديل الأثاث':room?.name || 'مساحة الرسم';
    menu.append(title);
    menu.addEventListener('keydown',event=>{
      if(!['Tab','ArrowDown','ArrowUp','Home','End'].includes(event.key))return;
      const buttons=[...menu.querySelectorAll('button')],index=buttons.indexOf(document.activeElement);
      const next=event.key==='Home'?0:event.key==='End'?buttons.length-1:
        (index+(event.key==='ArrowUp'||event.key==='Tab'&&event.shiftKey?-1:1)+buttons.length)%buttons.length;
      event.preventDefault();event.stopPropagation();buttons[next]?.focus();
    });
    const add=(text,fn)=>{
      const button=document.createElement('button');button.type='button';button.textContent=text;
      button.onclick=()=>{close();editor.canvas.focus({preventScroll:true});fn();};
      menu.append(button);
    };
    if(hit?.kind==='labels' || (!hit && room)) {
      add('اسم الغرفة واستخدامها',()=>rename(editor.doc.labels.find(l=>l.id===hit?.id),room));
      if(room?.label){
        add('توسيع الغرفة',()=>rooms.propose(room,false));
        add('اقتطاع غرفة نوم',()=>rooms.propose(room,true));
        add('دمج مع غرفة مجاورة',()=>rooms.merge(room));
        const lockLabel=rooms.isSourceLocked(room)?'مصدر تثبيت الغرفة':rooms.isLocked(room)?'إلغاء تثبيت الغرفة':'تثبيت الغرفة';
        add(lockLabel,()=>rooms.toggleLock(room));
      }
      add('إضافة باب أو نافذة',()=>editor.setTool('opening'));
      add('تأثيث الغرفة',()=>editor.setTool('fixture'));
    } else if(!hit) {
      add('رسم غرفة',()=>editor.setTool('rect'));
      add('رسم جدار',()=>editor.setTool('wall'));
      add('قياس المساحة المتاحة',()=>editor.setTool('measure'));
    } else {
      add(hit.kind==='walls'?'أبعاد الجدار وسماكته':hit.kind==='openings'?'موضع الفتحة وعرضها':'خصائص العنصر',properties);
      if(hit.kind==='walls') {
        add('إضافة باب أو نافذة',()=>editor.setTool('opening'));
        add('تقسيم الجدار من المنتصف',()=>{
          const wall=editor.doc.walls.find(item=>item.id===hit.id);
          if(wall) editor.exec({type:'split-wall',id:wall.id,at:{x:(wall.a.x+wall.b.x)/2,y:(wall.a.y+wall.b.y)/2}},'تقسيم جدار');
        });
      }
      if(hit.kind==='openings' && ['door','door2'].includes(editor.doc.openings.find(o=>o.id===hit.id)?.kind))
        add('عكس اتجاه الفتح',()=>editor.exec({type:'flip-opening',id:hit.id,what:'swing'},'اتجاه الباب'));
      if(hit.kind==='fixtures'){
        add('تدوير القطعة',()=>editor.rotateSelection(Math.PI/2));
        add('تكرار القطعة',()=>editor.duplicateSelection());
      }
      if(hit.kind==='openings' || hit.kind==='fixtures')
        add(hit.kind==='openings'?'حذف الفتحة':'حذف القطعة',()=>editor.deleteSelection());
    }
    add('إغلاق',()=>{});
    document.body.append(menu);
    const size=menu.getBoundingClientRect();
    menu.style.left=Math.max(8,Math.min(clientX,document.documentElement.clientWidth-size.width-8))+'px';
    menu.style.top=Math.max(8,Math.min(clientY,innerHeight-size.height-8))+'px';
    menu.querySelector('button').focus({preventScroll:true});
    // Touch synthesizes a final canvas click after pointerup. Restore menu
    // focus after that click so external keyboards can use the same actions.
    const opened=menu;
    requestAnimationFrame(()=>{if(menu===opened)menu.querySelector('button').focus({preventScroll:true});});
  }
  document.addEventListener('pointerdown',e=>{if(menu&&!menu.contains(e.target)) close();},true);
  document.addEventListener('keydown',e=>{if(menu&&e.key==='Escape'){e.preventDefault();e.stopPropagation();close();editor.canvas.focus();}},true);
  window.addEventListener('resize',close);
  editor.opts.contextMenu=show;
}
