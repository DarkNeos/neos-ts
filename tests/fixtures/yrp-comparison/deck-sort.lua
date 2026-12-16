local setup=Effect.GlobalEffect()
setup:SetType(0x802) -- FIELD | CONTINUOUS
setup:SetCode(1040) -- EVENT_ADJUST
setup:SetOperation(function(effect)
  effect:Reset()
  Duel.SortDecktop(0,0,3)
  for i=1,3 do
    Duel.MoveSequence(Duel.GetDecktopGroup(0,1):GetFirst(),1) -- bottom
  end
end)
Duel.RegisterEffect(setup,0)
