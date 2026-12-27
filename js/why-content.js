// NeuroTrace — static text for the "Why this works" page.
// Kept in its own module so index.html stays small.

export const WHY_HTML = `
      <article class="prose">
        <p class="eyebrow">Why this works</p>
        <h1>The science behind NeuroTrace</h1>
        <p class="lead">
          Each test comes from a classic line of research. This page explains what the
          tests measure, what the model can and cannot tell you, and where to read the
          original papers.
        </p>

        <h2>1. Working memory and the magic number</h2>
        <p>
          Working memory is the small amount of information you can hold in mind and use
          right now. George Miller (1956) famously wrote that people can hold about seven
          items, plus or minus two. Later work showed that pure storage is smaller. Nelson
          Cowan (2001) reviewed many experiments and put the limit at about <strong>four
          chunks</strong> when people cannot rehearse silently.
        </p>
        <p>
          Our sequence test is built on that idea. Digits are shown quickly, one at a time.
          You type them back, and the length grows until you miss two tries at the same
          length. Your <em>span</em> is the longest length you got right at least once.
          Chunking helps: a sequence you can group is easier than random digits. That is why
          the test uses random digits and does not repeat the same digit twice in a row.
        </p>
        <p class="ref">Miller, G. A. (1956). The magical number seven, plus or minus two: Some limits on our capacity for processing information. <em>Psychological Review, 63</em>(2), 81–97.</p>
        <p class="ref">Cowan, N. (2001). The magical number 4 in short-term memory: A reconsideration of mental storage capacity. <em>Behavioral and Brain Sciences, 24</em>(1), 87–114.</p>

        <h2>2. Stroop interference</h2>
        <p>
          In 1935 John Ridley Stroop asked people to name the ink colour of printed words.
          When the word was a colour name printed in a different colour (the word BLUE in
          red ink), people answered more slowly and made more errors than when the word
          matched the ink. Reading is automatic for people who read fluently, so the word
          meaning gets in the way of naming the ink colour.
        </p>
        <p>
          NeuroTrace shows 24 trials: 8 where the word and ink agree, and 16 where they
          disagree. We take the average correct response time. The <em>interference score</em>
          is the average time on disagreeing trials minus the average time on agreeing trials.
          A positive score is the usual finding. A single missed trial or a lucky guess is
          noise, which is why we use averages.
        </p>
        <p class="ref">Stroop, J. R. (1935). Studies of interference in serial verbal reactions. <em>Journal of Experimental Psychology, 18</em>(6), 643–662.</p>
        <p class="ref">MacLeod, C. M. (1991). Half a century of research on the Stroop effect: An integrative review. <em>Psychological Bulletin, 109</em>(2), 163–203.</p>

        <h2>3. Forgetting and the Ebbinghaus curve</h2>
        <p>
          Hermann Ebbinghaus (1885) memorised lists of nonsense syllables and tested himself
          after different delays. He found that memory drops steeply at first and then more
          slowly. Later re-analysis of his data fits a simple curve, R = e<sup>−t/S</sup>, with
          S near 1.84 hours (Murre &amp; Dros, 2015). Ebbinghaus was his own only participant,
          so the exact numbers are less important than the shape.
        </p>
        <p>
          Our word test uses 10 common words, a 15-second study phase, a free recall, a
          30-second distraction and a second free recall. The first minute only shows you the
          very start of the curve. <strong>No four-minute test can measure how much you
          remember tomorrow.</strong> So the model does not claim to. It predicts a likely
          daily decay rate from your span, Stroop result and recall scores, using rules
          learned from synthetic data. The result page shows that prediction as a dotted-in
          curve and the two points you really measured.
        </p>
        <p class="ref">Ebbinghaus, H. (1885). <em>Über das Gedächtnis</em>. Duncker &amp; Humblot. English translation: <em>Memory: A Contribution to Experimental Psychology</em> (1913), Teachers College, Columbia University.</p>
        <p class="ref">Murre, J. M. J., &amp; Dros, J. (2015). Replication and analysis of Ebbinghaus' forgetting curve. <em>PLoS ONE, 10</em>(7), e0120644.</p>

        <h2>4. The spacing effect</h2>
        <p>
          Studying the same material on several days beats studying it once in a long block.
          Cepeda and colleagues (2006) reviewed hundreds of experiments and found that
          spaced practice wins, and that the best gap grows with how long you need to
          remember. Retrieving information from memory also helps more than re-reading it:
          that is the testing effect (Roediger &amp; Karpicke, 2006).
        </p>
        <p>
          NeuroTrace turns these ideas into three short rules. First, review new material
          after about a day rather than on the same day. Second, stretch the gaps each time
          (for example 1, 3 and 6 days for a steady learner; 2 and 5 days when memory holds
          well; 1, 2 and 4 days when it fades fast). Third, always try to recall before you
          look at your notes.
        </p>
        <p class="ref">Cepeda, N. J., Pashler, H., Vul, E., Wixted, J. T., &amp; Rohrer, D. (2006). Distributed practice in verbal recall tasks: A review and quantitative synthesis. <em>Psychological Bulletin, 132</em>(3), 354–380.</p>
        <p class="ref">Roediger, H. L., &amp; Karpicke, J. D. (2006). Test-enhanced learning: Taking memory tests improves long-term retention. <em>Psychological Science, 17</em>(3), 249–255.</p>

        <h2>5. What the AI part does — and does not do</h2>
        <ul>
          <li><strong>Input:</strong> seven numbers from your tests: span, Stroop interference (ms), Stroop error rate, mean Stroop speed (ms), immediate recall, delayed recall and the short-delay drop.</li>
          <li><strong>Model:</strong> a multinomial logistic regression for the learner profile, plus a ridge regression for the daily decay rate k. Both are small linear models, trained with scikit-learn and exported to JSON.</li>
          <li><strong>Training data: synthetic.</strong> The 3,000 rows were generated by hand-written rules in <code>ml/train.py</code>. The reported accuracy shows that the code learns those rules. It does not show that the model works on real students.</li>
          <li><strong>Inference:</strong> the browser loads the JSON file once and does the maths in plain JavaScript. Nothing is sent to a server.</li>
          <li><strong>Limit:</strong> the plan uses your predicted decay to choose review gaps, but the exact gains are not measured. Future work: run a real study with consenting students and compare plans.</li>
        </ul>

        <h2>References</h2>
        <ol class="refs">
          <li>Cepeda, N. J., Pashler, H., Vul, E., Wixted, J. T., &amp; Rohrer, D. (2006). Distributed practice in verbal recall tasks: A review and quantitative synthesis. <em>Psychological Bulletin, 132</em>(3), 354–380.</li>
          <li>Cowan, N. (2001). The magical number 4 in short-term memory: A reconsideration of mental storage capacity. <em>Behavioral and Brain Sciences, 24</em>(1), 87–114.</li>
          <li>Ebbinghaus, H. (1885). <em>Über das Gedächtnis: Untersuchungen zur experimentellen Psychologie</em>. Leipzig: Duncker &amp; Humblot. English translation (1913): <em>Memory: A Contribution to Experimental Psychology</em>. New York: Teachers College, Columbia University.</li>
          <li>MacLeod, C. M. (1991). Half a century of research on the Stroop effect: An integrative review. <em>Psychological Bulletin, 109</em>(2), 163–203.</li>
          <li>Miller, G. A. (1956). The magical number seven, plus or minus two: Some limits on our capacity for processing information. <em>Psychological Review, 63</em>(2), 81–97.</li>
          <li>Murre, J. M. J., &amp; Dros, J. (2015). Replication and analysis of Ebbinghaus' forgetting curve. <em>PLoS ONE, 10</em>(7), e0120644.</li>
          <li>Roediger, H. L., &amp; Karpicke, J. D. (2006). Test-enhanced learning: Taking memory tests improves long-term retention. <em>Psychological Science, 17</em>(3), 249–255.</li>
          <li>Stroop, J. R. (1935). Studies of interference in serial verbal reactions. <em>Journal of Experimental Psychology, 18</em>(6), 643–662.</li>
        </ol>
        <p class="muted small">These are classic papers, cited in APA style. The Ebbinghaus reference curve uses the S = 1.84 h fit by Murre &amp; Dros (2015).</p>
      </article>
`;
