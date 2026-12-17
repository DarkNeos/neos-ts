local setup=Effect.GlobalEffect()
setup:SetType(0x802) -- FIELD | CONTINUOUS
setup:SetCode(1040) -- EVENT_ADJUST
setup:SetOperation(function(effect)
  effect:Reset()
  local first=Duel.CreateToken(1,90000163)
  local second=Duel.CreateToken(1,90000164)
  Duel.MoveToField(first,1,1,8,10,false,2)
  Duel.MoveToField(second,1,1,8,10,false,4)
  for i=1,4 do
    Duel.ShuffleSetCard(Group.FromCards(first,second))
    Duel.SelectYesNo(0,1)
  end
end)
Duel.RegisterEffect(setup,0)
