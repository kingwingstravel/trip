/* King Wings — туристический слой карты: нарисованные главные места (SVG, лёгкая анимация). */
(function(){
const S=(w,h,b)=>'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+w+' '+h+'" width="'+w+'" height="'+h+'">'+b+'</svg>';
const ICON={
 lake:S(70,44,'<ellipse cx="35" cy="24" rx="33" ry="17" fill="#4dabf7" stroke="#1c7ed6" stroke-width="2"/><g class="tw-wave" stroke="#fff" stroke-width="2.4" fill="none" stroke-linecap="round"><path d="M14 22q5-4 10 0t10 0"/><path d="M34 30q5-4 10 0t10 0"/><path d="M22 14q4-3 8 0"/></g>'),
 mount:S(64,48,'<path d="M2 46 L22 12 L32 26 L42 6 L62 46Z" fill="#8c6d4f" stroke="#5c4632" stroke-width="2" stroke-linejoin="round"/><path d="M42 6 L35 20 L39 18 L42 22 L46 17 L49 19Z" fill="#fff"/><path d="M22 12 L17 21 L21 19 L24 22 L27 19Z" fill="#fff"/><path d="M2 46 L14 32 L24 46Z" fill="#5c940d" opacity=".85"/>'),
 tower:S(40,60,'<rect x="13" y="16" width="14" height="40" rx="2" fill="#d9a066" stroke="#8a5a2b" stroke-width="2"/><rect x="10" y="10" width="20" height="8" rx="2" fill="#c08350" stroke="#8a5a2b" stroke-width="2"/><g stroke="#8a5a2b" stroke-width="1.6"><path d="M13 26h14M13 36h14M13 46h14"/></g><rect x="6" y="55" width="28" height="4" rx="2" fill="#8a5a2b"/>'),
 rocks:S(66,46,'<path d="M2 44 Q8 18 18 22 Q22 8 32 14 Q40 4 48 16 Q58 14 64 44Z" fill="#e8590c" stroke="#a63e0a" stroke-width="2"/><path d="M8 34 Q20 28 30 34 M30 26 Q42 20 54 28" stroke="#ffd8a8" stroke-width="2.4" fill="none" stroke-linecap="round"/>'),
 bulls:S(70,46,'<g fill="#c92a2a" stroke="#7d1a1a" stroke-width="1.8"><path d="M2 44 L8 14 L16 44Z"/><path d="M12 44 L20 8 L28 44Z"/><path d="M24 44 L31 12 L38 44Z"/><path d="M34 44 L41 6 L48 44Z"/><path d="M44 44 L51 14 L58 44Z"/><path d="M54 44 L61 18 L68 44Z"/></g>'),
 spring:S(56,52,'<ellipse cx="28" cy="40" rx="24" ry="10" fill="#74c0fc" stroke="#1c7ed6" stroke-width="2"/><g class="tw-steam" stroke="#adb5bd" stroke-width="3" fill="none" stroke-linecap="round"><path d="M18 30q-4-6 0-12t0-12"/><path d="M28 30q-4-6 0-12t0-12"/><path d="M38 30q-4-6 0-12t0-12"/></g>'),
 fall:S(52,60,'<path d="M2 58 L10 4 L42 4 L50 58Z" fill="#868e96" stroke="#495057" stroke-width="2"/><rect x="18" y="4" width="16" height="50" fill="#a5d8ff"/><g class="tw-fall" stroke="#fff" stroke-width="2.4" stroke-linecap="round"><path d="M22 8v10M28 16v10M24 28v10M30 36v10"/></g><ellipse cx="26" cy="54" rx="14" ry="4" fill="#4dabf7"/>'),
 yurt:S(56,46,'<path d="M4 30 Q28 0 52 30Z" fill="#fff4e6" stroke="#a0522d" stroke-width="2"/><rect x="6" y="30" width="44" height="14" fill="#fff4e6" stroke="#a0522d" stroke-width="2"/><path d="M6 33h44M6 40h44" stroke="#e8590c" stroke-width="2"/><rect x="23" y="32" width="10" height="12" fill="#c92a2a"/><circle cx="28" cy="10" r="3" fill="#a0522d"/>'),
 mosque:S(60,54,'<path d="M6 22 L30 6 L54 22Z" fill="#2b8a3e" stroke="#1b5e2a" stroke-width="2"/><path d="M12 30 L30 18 L48 30Z" fill="#2f9e44" stroke="#1b5e2a" stroke-width="2"/><rect x="14" y="30" width="32" height="22" fill="#fab005" stroke="#a66b00" stroke-width="2"/><rect x="26" y="38" width="8" height="14" fill="#a66b00"/>'),
 caravan:S(66,46,'<rect x="4" y="22" width="58" height="22" fill="#c9a77c" stroke="#7a5c3a" stroke-width="2"/><path d="M20 22 Q33 2 46 22Z" fill="#b8926a" stroke="#7a5c3a" stroke-width="2"/><path d="M28 44 v-12 q5-6 10 0 v12" fill="#7a5c3a"/>'),
 eagle:S(64,44,'<g class="tw-fly"><path d="M32 20 Q18 4 2 10 Q16 14 22 24 Q12 26 6 34 Q20 32 28 28 L32 36 L36 28 Q44 32 58 34 Q52 26 42 24 Q48 14 62 10 Q46 4 32 20Z" fill="#5c3d2e" stroke="#2b1a10" stroke-width="1.6"/><circle cx="32" cy="18" r="4" fill="#fff"/><path d="M32 19 l3 2 -3 1z" fill="#fab005"/></g>'),
 canyon:S(66,46,'<path d="M2 44 L2 14 Q10 10 16 16 L22 44Z" fill="#d9480f"/><path d="M44 44 L50 12 Q58 8 64 14 L64 44Z" fill="#d9480f"/><path d="M22 44 Q33 34 44 44Z" fill="#4dabf7"/><path d="M2 14 Q10 10 16 16 M50 12 Q58 8 64 14" stroke="#7d2a06" stroke-width="2" fill="none"/>'),
 boat:S(60,46,'<g class="tw-bob"><path d="M28 4 L28 30 L48 30Z" fill="#fff" stroke="#495057" stroke-width="2"/><path d="M26 10 L12 30 L26 30Z" fill="#ffe066" stroke="#495057" stroke-width="2"/><path d="M6 32 L54 32 L46 40 L14 40Z" fill="#1c7ed6" stroke="#0b4a8b" stroke-width="2"/></g><path d="M2 44q7-4 14 0t14 0t14 0t14 0" stroke="#4dabf7" stroke-width="2.4" fill="none"/>')
};
window.KG_TOUR={ICON,PLACES:[
 ['Иссык-Куль','lake',42.45,77.30,1.6],
 ['Сон-Куль','lake',41.84,75.13,1.1],
 ['Ала-Арча','mount',42.56,74.48,1],
 ['Башня Бурана','tower',42.7466,75.2497,1],
 ['Чон-Кемин','yurt',42.80,76.15,.9],
 ['Яхты · Чолпон-Ата','boat',42.63,77.08,.9],
 ['Беркутчи · Боконбаево','eagle',42.10,76.98,.9],
 ['Сказка','rocks',42.158,77.368,1],
 ['Барскоон, водопады','fall',41.96,77.62,.9],
 ['Джети-Огуз','bulls',42.33,78.23,1],
 ['Каракол','mosque',42.49,78.40,.9],
 ['Алтын-Арашан','spring',42.37,78.62,.9],
 ['Таш-Рабат','caravan',40.82,75.29,1],
 ['Кольсай','lake',42.99,78.33,.8],
 ['Чарын','canyon',43.35,79.08,1],
 ['Юрты Сон-Куля','yurt',41.93,75.22,.8]
]};
})();
