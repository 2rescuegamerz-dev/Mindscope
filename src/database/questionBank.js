// SERVER-SIDE ONLY. Contains answer keys; never serve this file to the browser.
// Option = string (same in both languages) or {en, hi}. `correct` indexes the ORIGINAL order.
const Q = (id, domain, diff, en, hi, options, correct, explanation, extra = {}) =>
  ({ id, domain, difficulty: diff, text: { en, hi }, options, correct, explanation, ...extra });
const O = (en, hi) => ({ en, hi });
const mem = (id, diff, seq, ms, en, hi, options) =>
  Q(id, 'memory', diff, en, hi, options, 0, 'Reverse the displayed sequence: ' + [...seq].reverse().join(' ') + '.',
    { memory: { sequence: seq.join(' '), displayMs: ms } });

module.exports = [
  Q('L01','logical',1,'Find the next number: 3, 6, 11, 18, 27, ?','अगली संख्या ज्ञात करें: 3, 6, 11, 18, 27, ?',['34','36','38','40'],2,'Differences are +3, +5, +7, +9, +11.'),
  Q('L02','logical',2,'Find the next letter: A, C, F, J, O, ?','अगला अक्षर ज्ञात करें: A, C, F, J, O, ?',['T','U','V','W'],1,'Letter jumps are +2, +3, +4, +5, +6.'),
  Q('L03','logical',3,'All tulips are flowers. Some flowers fade quickly. Which conclusion must be true?','सभी ट्यूलिप फूल हैं। कुछ फूल जल्दी मुरझा जाते हैं। कौन-सा निष्कर्ष निश्चित रूप से सही है?',
    [O('All tulips fade quickly.','सभी ट्यूलिप जल्दी मुरझाते हैं।'),O('Some tulips fade quickly.','कुछ ट्यूलिप जल्दी मुरझाते हैं।'),O('No tulips fade quickly.','कोई भी ट्यूलिप जल्दी नहीं मुरझाता।'),O('No conclusion about tulips fading is certain.','ट्यूलिप के मुरझाने के बारे में कोई निष्कर्ष निश्चित नहीं है।')],3,'We do not know whether the flowers that fade quickly include tulips.'),
  Q('L04','logical',4,'If P is true, Q must be true. Q is false. What follows logically?','यदि P सत्य है, तो Q भी सत्य होना चाहिए। Q असत्य है। तार्किक रूप से क्या निष्कर्ष निकलेगा?',
    [O('P is false.','P असत्य है।'),O('P is true.','P सत्य है।'),O('Q must become true.','Q को सत्य हो जाना चाहिए।'),O('Nothing can be concluded.','कुछ भी निष्कर्ष नहीं निकाला जा सकता।')],0,'Modus tollens: if P implies Q and Q is false, P must be false.'),
  Q('N01','numerical',1,'Four identical machines produce four items in four minutes. How many items will eight machines produce in four minutes?','चार समान मशीनें चार मिनट में चार वस्तुएँ बनाती हैं। आठ मशीनें चार मिनट में कितनी वस्तुएँ बनाएँगी?',['4','8','12','16'],1,'Each machine produces one item in four minutes.'),
  Q('N02','numerical',2,'A recipe needs 3 cups of flour for 2 cups of water. How much water is needed for 9 cups of flour?','एक रेसिपी में 3 कप आटे के लिए 2 कप पानी चाहिए। 9 कप आटे के लिए कितना पानी चाहिए?',[O('4 cups','4 कप'),O('5 cups','5 कप'),O('6 cups','6 कप'),O('8 cups','8 कप')],2,'Both quantities increase proportionally by a factor of three.'),
  Q('N03','numerical',3,'Find the next number: 2, 3, 5, 8, 12, 17, ?','अगली संख्या ज्ञात करें: 2, 3, 5, 8, 12, 17, ?',['21','22','23','24'],2,'Differences are +1, +2, +3, +4, +5, +6.'),
  Q('N04','numerical',4,'An item costs ₹500. It receives a 20% discount, followed by a 10% tax on the discounted price. What is the final price?','एक वस्तु की कीमत ₹500 है। उस पर 20% छूट मिलती है और फिर छूट के बाद की कीमत पर 10% टैक्स लगता है। अंतिम कीमत क्या होगी?',['₹400','₹420','₹440','₹450'],2,'₹500 × 0.8 × 1.1 = ₹440.'),
  Q('V01','visual',1,'A sequence contains a triangle, square, pentagon and hexagon. Which polygon comes next?','एक क्रम में त्रिभुज, वर्ग, पंचभुज और षट्भुज हैं। अगला बहुभुज कौन-सा होगा?',[O('Triangle','त्रिभुज'),O('Hexagon','षट्भुज'),O('Heptagon','सप्तभुज'),O('Octagon','अष्टभुज')],2,'The number of sides increases from 3 to 7.'),
  Q('V02','visual',2,'An arrow points upward (↑). It is rotated 90 degrees clockwise. Where does it point?','एक तीर ऊपर (↑) की ओर है। इसे 90 डिग्री दक्षिणावर्त घुमाया जाता है। अब यह किस दिशा में होगा?',['←','→','↓','↑'],1,'A 90-degree clockwise rotation changes upward to right.'),
  Q('V03','visual',3,'Complete the matrix:\n○ △ □\n△ □ ○\n□ ○ ?','मैट्रिक्स को पूरा करें:\n○ △ □\n△ □ ○\n□ ○ ?',['○','△','□','◇'],1,'Each row shifts the symbols one position to the left.'),
  Q('V04','visual',4,'An arrow points diagonally upward-right (↗). It is reflected across a vertical mirror line. What is its new direction?','एक तीर तिरछे ऊपर-दाएँ (↗) की ओर है। इसे एक ऊर्ध्वाधर दर्पण रेखा में प्रतिबिंबित किया जाता है। अब इसकी दिशा क्या होगी?',['↖','↘','↙','↗'],0,'Vertical reflection reverses the horizontal direction.'),
  mem('W01',1,[4,8,2],3000,'Remember the digits and enter them in reverse order.','अंकों को याद रखें और उन्हें उल्टे क्रम में चुनें।',['2 8 4','4 2 8','8 4 2','2 4 8']),
  mem('W02',2,[7,2,9,4],3500,'Recall the displayed digits in reverse order.','दिखाए गए अंकों को उल्टे क्रम में याद करके चुनें।',['4 9 2 7','4 2 9 7','7 9 2 4','9 4 2 7']),
  mem('W03',3,[6,1,8,3,5],4500,'Recall the five digits in reverse order.','पाँचों अंकों को उल्टे क्रम में याद करके चुनें।',['5 3 8 1 6','5 8 3 1 6','3 5 8 1 6','5 3 1 8 6']),
  mem('W04',4,[9,2,7,4,1,8],5500,'Recall all six digits in reverse order.','सभी छह अंकों को उल्टे क्रम में याद करके चुनें।',['8 1 4 7 2 9','8 4 1 7 2 9','1 8 4 7 2 9','8 1 7 4 2 9']),
  Q('R01','verbal',1,'Bird is to nest as bee is to ____.','पक्षी का संबंध घोंसले से है, उसी प्रकार मधुमक्खी का संबंध किससे है?',[O('Forest','जंगल'),O('Hive','छत्ता'),O('River','नदी'),O('Leaf','पत्ता')],1,'A nest is where a bird lives; a hive is where bees live.'),
  Q('R02','verbal',2,'Which item does not belong with the others?','इनमें से कौन-सी आकृति बाकी आकृतियों से अलग है?',[O('Square','वर्ग'),O('Triangle','त्रिभुज'),O('Circle','वृत्त'),O('Cube','घन')],3,'Cube is three-dimensional; the others are two-dimensional.'),
  Q('R03','verbal',3,'Thermometer is to temperature as compass is to ____.','थर्मामीटर का संबंध तापमान से है, उसी प्रकार कम्पास का संबंध किससे है?',[O('Distance','दूरी'),O('Direction','दिशा'),O('Speed','गति'),O('Weight','वज़न')],1,'A thermometer measures temperature; a compass shows direction.'),
  Q('R04','verbal',4,'A map guides someone along a route. In the same way, a recipe guides someone in preparing a ____.','मानचित्र किसी व्यक्ति को रास्ते पर मार्गदर्शन देता है। उसी प्रकार रेसिपी किस चीज़ को तैयार करने में मार्गदर्शन देती है?',[O('Meal','भोजन'),O('Journey','यात्रा'),O('Map','मानचित्र'),O('Direction','दिशा')],0,'A recipe guides the preparation of a meal.')
];
