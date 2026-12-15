<!--
  The mask of the hidden amounts, shared by MoneyAmount and XpAmount (balance visibility).
  No props on purpose: the amount that hides itself passes its own class («money», «xp»),
  which Vue lands on this root element, so the parent's scoped styles and its tests keep
  finding the mask. `role` and `aria-label` are the ones those tests look for.
-->
<template>
  <span role="img" aria-label="Import ocult">••••</span>
</template>
